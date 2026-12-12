import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import type { Stats } from 'node:fs';
import path from 'node:path';
import { OnEvent, OnJob } from 'src/decorators.js';
import {
  AssetVisibility,
  ChecksumAlgorithm,
  DatabaseLock,
  ImmichWorker,
  JobName,
  JobStatus,
  LibraryChange,
  QueueName,
} from 'src/enum.js';
import type { ArgOf } from 'src/repositories/event.repository.js';
import { Resource } from 'src/resource-paths.js';
import { BaseService } from 'src/services/base.service.js';
import { diffLibrary } from 'src/services/library.service.js';
import type { JobOf } from 'src/types.js';
import { isAssetChecksumConstraint } from 'src/utils/database.js';
import { MainAlbumMembership, MainAlbumReconciler, getStorageLabels } from 'src/utils/main-album-reconciler.js';
import { describeMainFolder, getFolderSyncRoot, isMainFolderPath } from 'src/utils/main-folder.js';
import { mimeTypes } from 'src/utils/mime-types.js';
import { handlePromiseError } from 'src/utils/misc.js';

const FOLDER_SYNC_EXCLUSIONS = [
  '**/@eaDir/**',
  '**/._*',
  '**/#recycle/**',
  '**/#snapshot/**',
  '**/.stversions/**',
  '**/.stfolder/**',
];

const FILE_SYNC_CONCURRENCY = 8;

const STALE_MAIN_ALBUM_HOURS = 24;

const FOLDER_SYNC_REMOVE_DELAY_MS = 15_000;

type SyncedAsset = { id: string; originalPath: string; isOffline: boolean; fileModifiedAt: Date };

@Injectable()
export class FolderSyncService extends BaseService {
  private stopWatching?: () => Promise<void>;

  @OnEvent({ name: 'ConfigInit', workers: [ImmichWorker.Microservices] })
  async onConfigInit() {
    if (this.stopWatching) {
      return;
    }

    const lock = await this.databaseRepository.tryLock(DatabaseLock.FolderSyncWatch);
    if (!lock) {
      return;
    }

    this.watch();
    await this.jobRepository.queue({ name: JobName.FolderSyncQueueAll });
  }

  @OnEvent({ name: 'AppShutdown' })
  async onShutdown() {
    await this.stopWatching?.();
    this.stopWatching = undefined;
  }

  @OnEvent({ name: 'UserCreate' })
  async onUserCreate({ isAdmin }: ArgOf<'UserCreate'>) {
    if (isAdmin) {
      await this.jobRepository.queue({ name: JobName.FolderSyncQueueAll });
    }
  }

  @OnEvent({ name: 'AssetRestoreAll' })
  async onAssetRestoreAll({ assetIds }: ArgOf<'AssetRestoreAll'>) {
    const owner = await this.userRepository.getAdmin();
    if (!owner || assetIds.length === 0) {
      return;
    }

    await this.reconcileMainAlbums(owner.id, await this.assetRepository.getMainAlbumMemberships(assetIds));
  }

  private watch() {
    const root = getFolderSyncRoot();
    const matcher = this.storageRepository.createMatcher({
      pathsToCrawl: [root],
      exclusionPatterns: FOLDER_SYNC_EXCLUSIONS,
      includeHidden: false,
      extensions: mimeTypes.getSupportedFileExtensions(),
    });

    const onFileChanged = async (filePath: string) => {
      if (matcher.includes(filePath)) {
        await this.jobRepository.queue({ name: JobName.FolderSyncFiles, data: { paths: [filePath] } });
      }
    };

    const onFileRemoved = async (filePath: string) => {
      if (matcher.includes(filePath)) {
        await this.jobRepository.queue({
          name: JobName.FolderSyncRemove,
          data: { paths: [filePath], delay: FOLDER_SYNC_REMOVE_DELAY_MS },
        });
      }
    };

    this.logger.log(`Watching ${root} for changes`);

    this.stopWatching = this.storageRepository.watch(
      [root],
      {
        usePolling: false,
        ignoreInitial: true,
        ignored: FOLDER_SYNC_EXCLUSIONS,
        awaitWriteFinish: { stabilityThreshold: 5000, pollInterval: 1000 },
      },
      {
        onReady: () => this.logger.log(`Watcher for ${root} is ready`),
        onAdd: (filePath) => handlePromiseError(onFileChanged(filePath), this.logger),
        onChange: (filePath) => handlePromiseError(onFileChanged(filePath), this.logger),
        onUnlink: (filePath) => handlePromiseError(onFileRemoved(filePath), this.logger),
        onError: (error) => this.logger.error(`Watcher for ${root} encountered error: ${error}`),
      },
    );
  }

  @OnJob({ name: JobName.FolderSyncQueueAll, queue: QueueName.Library })
  async handleQueueAll(): Promise<JobStatus> {
    const owner = await this.userRepository.getAdmin();
    if (!owner) {
      this.logger.debug('No admin user yet, skipping folder sync');
      return JobStatus.Skipped;
    }

    const root = getFolderSyncRoot();
    const rootStats = await this.storageRepository.stat(root).catch(() => null);
    if (!rootStats?.isDirectory()) {
      this.logger.warn(`Folder sync root ${root} is not a directory, skipping folder sync`);
      return JobStatus.Skipped;
    }

    this.logger.log(`Starting folder sync of ${root}`);

    const startedAt = new Date();
    const files = this.storageRepository.walkOrdered({
      pathsToCrawl: [root],
      includeHidden: false,
      exclusionPatterns: FOLDER_SYNC_EXCLUSIONS,
    });
    const assets = this.assetRepository.streamFolderSyncScan(root);

    const counts: Record<LibraryChange, number> = {
      [LibraryChange.Import]: 0,
      [LibraryChange.Offline]: 0,
      [LibraryChange.Online]: 0,
      [LibraryChange.Refresh]: 0,
    };

    for await (const [change, items] of diffLibrary(files, assets)) {
      counts[change] += items.length;
      switch (change) {
        case LibraryChange.Import: {
          await this.jobRepository.queue({ name: JobName.FolderSyncFiles, data: { paths: items } });
          break;
        }
        case LibraryChange.Offline: {
          await this.assetRepository.setOffline(items, startedAt);
          break;
        }
        case LibraryChange.Online: {
          await this.assetRepository.setOnline(items);
          break;
        }
        case LibraryChange.Refresh: {
          const refreshed = await this.assetRepository.getByIds(items);
          await this.jobRepository.queue({
            name: JobName.FolderSyncFiles,
            data: { paths: refreshed.map(({ originalPath }) => originalPath) },
          });
          break;
        }
      }
    }

    for await (const page of this.assetRepository.streamMainAlbumMemberships(root)) {
      await this.reconcileMainAlbums(owner.id, page);
    }

    await this.removeStaleMainAlbums(owner.id);
    await this.syncMainAlbumNames(owner.id);

    this.logger.log(
      `Finished folder sync of ${root}: queued ${counts[LibraryChange.Import]} file(s) for import and ${counts[LibraryChange.Refresh]} for refresh, offlined ${counts[LibraryChange.Offline]} and onlined ${counts[LibraryChange.Online]} asset(s)`,
    );

    return JobStatus.Success;
  }

  @OnJob({ name: JobName.FolderSyncFiles, queue: QueueName.Library })
  async handleSyncFiles({ paths }: JobOf<JobName.FolderSyncFiles>): Promise<JobStatus> {
    const owner = await this.userRepository.getAdmin();
    if (!owner) {
      return JobStatus.Skipped;
    }

    const ignored = new Set(
      await this.reviewRepository.getIgnoredFiles(paths.map((filePath) => path.normalize(filePath))),
    );
    const syncPaths = paths.map((filePath) => path.normalize(filePath)).filter((filePath) => !ignored.has(filePath));

    const assetIds: string[] = [];
    for (let index = 0; index < syncPaths.length; index += FILE_SYNC_CONCURRENCY) {
      const batch = syncPaths.slice(index, index + FILE_SYNC_CONCURRENCY);
      const results = await Promise.all(
        batch.map((filePath) =>
          this.syncFile(filePath, owner.id).catch((error) => {
            this.logger.error(`Unable to sync ${filePath}: ${error}`);
          }),
        ),
      );
      assetIds.push(...results.filter((id): id is string => !!id));
    }

    await this.reconcileMainAlbums(owner.id, await this.assetRepository.getMainAlbumMemberships(assetIds));

    return JobStatus.Success;
  }

  @OnJob({ name: JobName.FolderSyncRemove, queue: QueueName.Library })
  async handleRemove({ paths }: JobOf<JobName.FolderSyncRemove>): Promise<JobStatus> {
    const offlineIds: string[] = [];
    for (const filePath of paths) {
      const asset = await this.assetRepository.getForFolderSync(path.normalize(filePath));
      if (!asset || asset.isOffline) {
        continue;
      }

      if (await this.storageRepository.checkFileExists(asset.originalPath)) {
        continue;
      }

      offlineIds.push(asset.id);
    }

    if (offlineIds.length > 0) {
      this.logger.log(`Moving ${offlineIds.length} asset(s) to trash because their file was removed`);
      await this.assetRepository.setOffline(offlineIds, new Date());
    }

    return JobStatus.Success;
  }

  private async syncFile(filePath: string, ownerId: string): Promise<string | undefined> {
    const stats = await this.storageRepository.stat(filePath).catch(() => null);
    if (!stats?.isFile()) {
      return;
    }

    const existing = await this.assetRepository.getForFolderSync(filePath);
    if (existing) {
      return this.refreshAsset(existing, stats);
    }

    const checksum = await this.cryptoRepository.hashFile(filePath);
    const match = await this.assetRepository.getByChecksum({ ownerId, checksum });
    if (match) {
      return this.relocateAsset(match, filePath);
    }

    return this.importAsset(filePath, ownerId, checksum, stats);
  }

  private async refreshAsset(asset: SyncedAsset, stats: Stats) {
    if (asset.isOffline) {
      await this.assetRepository.setOnline([asset.id]);
    }

    if (asset.fileModifiedAt.valueOf() === stats.mtime.valueOf()) {
      return asset.id;
    }

    this.logger.debug(`File of asset ${asset.id} changed: ${asset.originalPath}`);
    const checksum = await this.cryptoRepository.hashFile(asset.originalPath);
    await this.assetRepository.update({ id: asset.id, checksum, fileModifiedAt: stats.mtime });
    await this.jobRepository.queue({ name: JobName.SidecarCheck, data: { id: asset.id, source: 'upload' } });
    return asset.id;
  }

  private async relocateAsset(asset: SyncedAsset, filePath: string) {
    if (await this.storageRepository.checkFileExists(asset.originalPath)) {
      this.logger.warn(`Skipping ${filePath} because it is identical to ${asset.originalPath}`);
      return;
    }

    this.logger.log(`Asset ${asset.id} moved from ${asset.originalPath} to ${filePath}`);
    await this.assetRepository.update({
      id: asset.id,
      originalPath: filePath,
      originalFileName: path.basename(filePath),
    });

    if (asset.isOffline) {
      await this.assetRepository.setOnline([asset.id]);
    }

    await this.jobRepository.queue({ name: JobName.SidecarCheck, data: { id: asset.id } });
    return asset.id;
  }

  private async importAsset(filePath: string, ownerId: string, checksum: Buffer, stats: Stats) {
    try {
      const asset = await this.assetRepository.create({
        ownerId,
        libraryId: null,
        checksum,
        checksumAlgorithm: ChecksumAlgorithm.sha1File,
        originalPath: filePath,
        originalFileName: path.basename(filePath),
        fileCreatedAt: stats.mtime,
        fileModifiedAt: stats.mtime,
        localDateTime: stats.mtime,
        type: mimeTypes.assetType(filePath),
        visibility: AssetVisibility.Timeline,
      });

      await this.assetRepository.upsertExif({
        exif: { assetId: asset.id, fileSizeInByte: stats.size },
        lockedPropertiesBehavior: 'override',
      });
      await this.userRepository.updateUsage(ownerId, stats.size);
      await this.eventRepository.emit('AssetCreate', { asset });
      await this.jobRepository.queue({ name: JobName.SidecarCheck, data: { id: asset.id, source: 'upload' } });

      this.logger.debug(`Imported ${filePath} as asset ${asset.id}`);
      return asset.id;
    } catch (error) {
      if (isAssetChecksumConstraint(error)) {
        this.logger.warn(`Skipping ${filePath} because an identical file was imported concurrently`);
        return;
      }

      throw error;
    }
  }

  private async reconcileMainAlbums(ownerId: string, rows: MainAlbumMembership[]) {
    const reconciler = new MainAlbumReconciler({
      albumRepository: this.albumRepository,
      databaseRepository: this.databaseRepository,
      storageRepository: this.storageRepository,
      userRepository: this.userRepository,
      logger: this.logger,
    });
    const changedAlbumIds = await reconciler.reconcile(ownerId, rows);
    if (changedAlbumIds.length === 0) {
      return;
    }

    this.resourceRepository.send({
      userIds: [ownerId],
      changed: [Resource.albums(), ...changedAlbumIds.map((id) => Resource.album({ id }))],
    });
  }

  private async syncMainAlbumNames(ownerId: string) {
    const changed: string[] = [];
    for (const album of await this.albumRepository.getMainAlbums()) {
      const { albumName } = describeMainFolder(album.folderPath);
      if (album.albumName === albumName) {
        continue;
      }

      await this.albumRepository.updateName(album.id, albumName);
      changed.push(Resource.album({ id: album.id }));
    }

    if (changed.length === 0) {
      return;
    }

    this.logger.log(`Updated the names of ${changed.length} main album(s) to their folder names`);
    this.resourceRepository.send({ userIds: [ownerId], changed: [Resource.albums(), ...changed] });
  }

  private async removeStaleMainAlbums(ownerId: string) {
    const root = getFolderSyncRoot();
    const deletedBefore = DateTime.now().minus({ hours: STALE_MAIN_ALBUM_HOURS }).toJSDate();
    const deleted: string[] = [];

    const storageLabels = await getStorageLabels(this.userRepository);

    for (const album of await this.albumRepository.getStaleMainAlbums(deletedBefore)) {
      const isMainFolder = isMainFolderPath(album.folderPath, storageLabels);
      if (isMainFolder && (await this.storageRepository.checkFileExists(path.join(root, album.folderPath)))) {
        continue;
      }

      this.logger.log(`Removing main album ${album.id} because ${album.folderPath} is no longer a main folder`);
      await this.albumRepository.delete(album.id);
      deleted.push(Resource.album({ id: album.id }));
    }

    if (deleted.length > 0) {
      this.resourceRepository.send({ userIds: [ownerId], deleted });
    }
  }
}
