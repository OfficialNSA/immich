import path from 'node:path';
import { StorageCore } from 'src/cores/storage.core.js';
import { AssetFileType, AssetPathType, ChecksumAlgorithm, JobName } from 'src/enum.js';
import { AssetJobRepository } from 'src/repositories/asset-job.repository.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { CryptoRepository } from 'src/repositories/crypto.repository.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { ReviewRepository } from 'src/repositories/review.repository.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';
import { UserRepository } from 'src/repositories/user.repository.js';
import type { StorageAsset } from 'src/types.js';
import { getAssetFile } from 'src/utils/asset.util.js';
import { isAssetChecksumConstraint } from 'src/utils/database.js';
import { getStorageLabels } from 'src/utils/main-album-reconciler.js';
import { getFolderSyncRoot, isLibraryTreeFile } from 'src/utils/main-folder.js';

type Repositories = {
  assetRepository: AssetRepository;
  assetJobRepository: AssetJobRepository;
  cryptoRepository: CryptoRepository;
  jobRepository: JobRepository;
  reviewRepository: ReviewRepository;
  storageRepository: StorageRepository;
  userRepository: UserRepository;
  storageCore: StorageCore;
  logger: LoggingRepository;
};

export class MainFolderFiles {
  private storageLabels?: Set<string>;

  constructor(private repositories: Repositories) {}

  async place(id: string, ownerId: string, folder: string): Promise<string | undefined> {
    const asset = await this.repositories.assetJobRepository.getForStorageTemplateJob(id);
    if (!asset || asset.ownerId !== ownerId) {
      return;
    }

    const placedId = await this.placeAsset(asset, folder);
    if (!placedId) {
      return;
    }

    if (placedId === asset.id && asset.livePhotoVideoId) {
      const motion = await this.repositories.assetJobRepository.getForStorageTemplateJob(asset.livePhotoVideoId, {
        includeHidden: true,
      });
      if (motion && !StorageCore.isAndroidMotionPath(motion.originalPath)) {
        await this.placeAsset(motion, folder);
      }
    }

    return placedId;
  }

  private async placeAsset(asset: StorageAsset, folder: string): Promise<string | undefined> {
    if (path.dirname(asset.originalPath) === folder) {
      return asset.id;
    }

    const storageLabels = await this.getStorageLabels();
    if (!asset.isExternal && isLibraryTreeFile(getFolderSyncRoot(), asset.originalPath, storageLabels)) {
      return (await this.moveFile(asset, folder)) ? asset.id : undefined;
    }

    return this.copyFile(asset, folder);
  }

  private async moveFile(asset: StorageAsset, folder: string): Promise<boolean> {
    const { storageCore, storageRepository, logger } = this.repositories;
    if (!asset.fileSizeInByte) {
      logger.warn(`Asset ${asset.id} has no file size yet, not moving it to ${folder}`);
      return false;
    }

    const newPath = await this.getAvailablePath(folder, path.basename(asset.originalPath));
    await storageCore.moveFile({
      entityId: asset.id,
      pathType: AssetPathType.Original,
      oldPath: asset.originalPath,
      newPath,
      assetInfo: { sizeInBytes: asset.fileSizeInByte, checksum: asset.checksum },
    });

    if (!(await storageRepository.checkFileExists(newPath))) {
      return false;
    }

    const sidecarPath = getAssetFile(asset.files, AssetFileType.Sidecar, { isEdited: false })?.path;
    if (sidecarPath) {
      await storageCore.moveFile({
        entityId: asset.id,
        pathType: AssetFileType.Sidecar,
        oldPath: sidecarPath,
        newPath: `${newPath}.xmp`,
      });
    }

    return true;
  }

  private async copyFile(asset: StorageAsset, folder: string): Promise<string | undefined> {
    const { assetRepository, cryptoRepository, reviewRepository, storageRepository, logger } = this.repositories;

    const checksum = asset.isExternal ? await cryptoRepository.hashFile(asset.originalPath) : asset.checksum;
    if (asset.isExternal) {
      const duplicate = await assetRepository.getByChecksum({ ownerId: asset.ownerId, checksum });
      if (duplicate && duplicate.id !== asset.id) {
        logger.log(`Asset ${asset.id} is identical to ${duplicate.id}, sorting that one instead`);
        await this.forget(asset);
        return this.place(duplicate.id, asset.ownerId, folder);
      }
    }

    storageRepository.mkdirSync(folder);
    const newPath = await this.getAvailablePath(folder, path.basename(asset.originalPath));
    await storageRepository.copyFile(asset.originalPath, newPath);
    const stats = await storageRepository.stat(asset.originalPath);
    await storageRepository.utimes(newPath, stats.atime, stats.mtime);

    const sidecar = getAssetFile(asset.files, AssetFileType.Sidecar, { isEdited: false });
    const newSidecarPath = `${newPath}.xmp`;
    if (sidecar) {
      await storageRepository.copyFile(sidecar.path, newSidecarPath);
    }

    try {
      await assetRepository.update({
        id: asset.id,
        originalPath: newPath,
        ...(asset.isExternal && {
          libraryId: null,
          isExternal: false,
          checksum,
          checksumAlgorithm: ChecksumAlgorithm.sha1File,
        }),
      });
    } catch (error) {
      await storageRepository.unlink(newPath);
      if (sidecar) {
        await storageRepository.unlink(newSidecarPath);
      }

      if (isAssetChecksumConstraint(error)) {
        logger.warn(`Asset ${asset.id} was imported again concurrently, not sorting it`);
        return;
      }

      throw error;
    }

    if (sidecar) {
      await assetRepository.upsertFile({
        assetId: asset.id,
        type: AssetFileType.Sidecar,
        path: newSidecarPath,
        isEdited: false,
      });
    }

    await reviewRepository.addIgnoredFiles([asset.originalPath, ...(sidecar ? [sidecar.path] : [])]);
    logger.log(`Copied ${asset.originalPath} to ${newPath} for asset ${asset.id}`);

    return asset.id;
  }

  private async forget(asset: StorageAsset) {
    await this.repositories.reviewRepository.addIgnoredFiles([asset.originalPath]);
    await this.repositories.jobRepository.queue({
      name: JobName.AssetDelete,
      data: { id: asset.id, deleteOnDisk: false },
    });
  }

  private async getAvailablePath(folder: string, filename: string) {
    const { name, ext } = path.parse(filename);
    let candidate = path.join(folder, filename);
    for (let count = 1; await this.repositories.storageRepository.checkFileExists(candidate); count++) {
      candidate = path.join(folder, `${name}+${count}${ext}`);
    }

    return candidate;
  }

  private async getStorageLabels() {
    this.storageLabels ??= await getStorageLabels(this.repositories.userRepository);
    return this.storageLabels;
  }
}
