import path from 'node:path';
import { AlbumUserRole, AssetOrder, DatabaseLock } from 'src/enum.js';
import { AlbumRepository } from 'src/repositories/album.repository.js';
import { DatabaseRepository } from 'src/repositories/database.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';
import { UserRepository } from 'src/repositories/user.repository.js';
import {
  MainFolder,
  describeMainFolder,
  getFolderDepth,
  getFolderSyncRoot,
  getMainFolders,
} from 'src/utils/main-folder.js';

export type MainAlbumMembership = {
  id: string;
  ownerId: string;
  originalPath: string;
  mainAlbums: { albumId: string; folderPath: string }[];
};

type MembershipChange = {
  row: MainAlbumMembership;
  desiredPaths: Set<string>;
  additions: MainFolder[];
  removals: MainAlbumMembership['mainAlbums'];
};

type Repositories = {
  albumRepository: AlbumRepository;
  databaseRepository: DatabaseRepository;
  storageRepository: StorageRepository;
  userRepository: UserRepository;
  logger: LoggingRepository;
};

export const getStorageLabels = async (userRepository: UserRepository) => {
  const users = await userRepository.getList({ withDeleted: true });
  return new Set(users.map(({ storageLabel }) => storageLabel).filter((label): label is string => !!label));
};

const isRenameOf = (oldFolderPath: string, folder: MainFolder) => {
  if (getFolderDepth(oldFolderPath) !== getFolderDepth(folder.folderPath)) {
    return false;
  }

  const sameParent = path.posix.dirname(oldFolderPath) === path.posix.dirname(folder.folderPath);
  const sameName = path.posix.basename(oldFolderPath) === path.posix.basename(folder.folderPath);
  const bothEvents = !!folder.event && !!describeMainFolder(oldFolderPath).event;
  return sameParent || sameName || bothEvents;
};

export class MainAlbumReconciler {
  constructor(private repositories: Repositories) {}

  async reconcile(ownerId: string, rows: MainAlbumMembership[]): Promise<string[]> {
    const { databaseRepository, userRepository } = this.repositories;
    const root = getFolderSyncRoot();
    const storageLabels = await getStorageLabels(userRepository);
    const changes = rows
      .filter((row) => row.ownerId === ownerId)
      .map((row) => this.getChange(row, getMainFolders(root, row.originalPath, storageLabels)))
      .filter(({ additions, removals }) => additions.length > 0 || removals.length > 0);

    if (changes.length === 0) {
      return [];
    }

    return databaseRepository.withLock(DatabaseLock.FolderSyncEvents, () => this.apply(root, ownerId, changes));
  }

  private getChange(row: MainAlbumMembership, desired: MainFolder[]): MembershipChange {
    const desiredPaths = new Set(desired.map(({ folderPath }) => folderPath));
    const currentPaths = new Set(row.mainAlbums.map(({ folderPath }) => folderPath));
    return {
      row,
      desiredPaths,
      additions: desired.filter(({ folderPath }) => !currentPaths.has(folderPath)),
      removals: row.mainAlbums.filter(({ folderPath }) => !desiredPaths.has(folderPath)),
    };
  }

  private async apply(root: string, ownerId: string, changes: MembershipChange[]) {
    const { albumRepository } = this.repositories;
    const resolvedAlbumIds = new Map<string, string>();
    const renamedAlbums = new Map<string, string>();
    const additions = new Map<string, string[]>();
    const removals = new Map<string, string[]>();

    for (const { row, additions: folders, removals: candidates } of changes) {
      for (const folder of folders) {
        let albumId = resolvedAlbumIds.get(folder.folderPath);
        if (!albumId) {
          albumId = await this.resolveAlbum(root, folder, ownerId, candidates, renamedAlbums);
          resolvedAlbumIds.set(folder.folderPath, albumId);
        }

        additions.set(albumId, [...(additions.get(albumId) ?? []), row.id]);
      }
    }

    for (const { row, desiredPaths, removals: memberships } of changes) {
      for (const { albumId, folderPath } of memberships) {
        if (desiredPaths.has(renamedAlbums.get(albumId) ?? folderPath)) {
          continue;
        }

        removals.set(albumId, [...(removals.get(albumId) ?? []), row.id]);
      }
    }

    for (const [albumId, assetIds] of additions) {
      await albumRepository.addAssetIds(albumId, assetIds);
    }

    for (const [albumId, assetIds] of removals) {
      await albumRepository.removeAssetIds(albumId, assetIds);
    }

    return [...new Set([...additions.keys(), ...removals.keys()])];
  }

  private async resolveAlbum(
    root: string,
    folder: MainFolder,
    ownerId: string,
    candidates: MainAlbumMembership['mainAlbums'],
    renamedAlbums: Map<string, string>,
  ) {
    const { albumRepository, storageRepository, logger } = this.repositories;
    const existing = await albumRepository.getByFolderPath(folder.folderPath);
    if (existing) {
      return existing.id;
    }

    for (const { albumId, folderPath } of candidates) {
      if (renamedAlbums.has(albumId) || !isRenameOf(folderPath, folder)) {
        continue;
      }

      if (await storageRepository.checkFileExists(path.join(root, folderPath))) {
        continue;
      }

      logger.log(`Folder ${folderPath} was renamed to ${folder.folderPath}`);
      await albumRepository.updateFolder(albumId, { folderPath: folder.folderPath, albumName: folder.albumName });
      renamedAlbums.set(albumId, folder.folderPath);
      return albumId;
    }

    logger.log(`Creating main album for ${folder.folderPath}`);
    const album = await albumRepository.create(
      { albumName: folder.albumName, folderPath: folder.folderPath, order: AssetOrder.Asc },
      [],
      [{ userId: ownerId, role: AlbumUserRole.Owner }],
      ownerId,
    );
    return album.id;
  }
}
