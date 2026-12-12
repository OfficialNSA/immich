import { Stats } from 'node:fs';
import { AlbumUserRole, AssetOrder, AssetStatus, AssetType, JobName, JobStatus } from 'src/enum.js';
import type { LibraryScanAsset } from 'src/repositories/asset.repository.js';
import { FolderSyncService } from 'src/services/folder-sync.service.js';
import { AssetFactory } from 'test/factories/asset.factory.js';
import { userStub } from 'test/fixtures/user.stub.js';
import { ServiceMocks, makeStream, newTestService } from 'test/utils.js';

const root = '/data/library';
const eventFolder = '2014/2014-08-05 PR_Bundescamp';
const filePath = `${root}/${eventFolder}/P1040320.JPG`;
const mtime = new Date('2014-08-05T10:00:00.000Z');

const fileStats = { isFile: () => true, isDirectory: () => false, mtime, size: 1234 } as Stats;

const membership = (dto: {
  id: string;
  originalPath: string;
  ownerId?: string;
  mainAlbums?: { albumId: string; folderPath: string }[];
}) => ({
  ownerId: userStub.admin.id,
  mainAlbums: [],
  ...dto,
});

const scanAsset = (originalPath: string, dto: Partial<LibraryScanAsset> = {}): LibraryScanAsset => ({
  id: originalPath,
  originalPath,
  isOffline: false,
  status: AssetStatus.Active,
  fileModifiedAt: mtime,
  ...dto,
});

describe(FolderSyncService.name, () => {
  let sut: FolderSyncService;
  let mocks: ServiceMocks;

  beforeEach(() => {
    ({ sut, mocks } = newTestService(FolderSyncService));
    mocks.user.getAdmin.mockResolvedValue(userStub.admin);
    mocks.user.getList.mockResolvedValue([]);
  });

  it('should work', () => {
    expect(sut).toBeDefined();
  });

  describe('onUserCreate', () => {
    it('should queue a full sync when the admin is created', async () => {
      await sut.onUserCreate({ ...userStub.admin, isAdmin: true } as any);

      expect(mocks.job.queue).toHaveBeenCalledWith({ name: JobName.FolderSyncQueueAll });
    });

    it('should not queue a sync for other users', async () => {
      await sut.onUserCreate({ ...userStub.user1, isAdmin: false } as any);

      expect(mocks.job.queue).not.toHaveBeenCalled();
    });
  });

  describe('onAssetRestoreAll', () => {
    it('should bring back the main albums of restored photos', async () => {
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([]);

      await sut.onAssetRestoreAll({ assetIds: ['asset-1'], userId: userStub.admin.id });

      expect(mocks.asset.getMainAlbumMemberships).toHaveBeenCalledWith(['asset-1']);
    });

    it('should skip when there is no admin', async () => {
      mocks.user.getAdmin.mockResolvedValue(void 0);

      await sut.onAssetRestoreAll({ assetIds: ['asset-1'], userId: userStub.admin.id });

      expect(mocks.asset.getMainAlbumMemberships).not.toHaveBeenCalled();
    });
  });

  describe('handleSyncFiles', () => {
    it('should skip when there is no admin', async () => {
      mocks.user.getAdmin.mockResolvedValue(void 0);

      await expect(sut.handleSyncFiles({ paths: [filePath] })).resolves.toBe(JobStatus.Skipped);

      expect(mocks.asset.create).not.toHaveBeenCalled();
    });

    it('should ignore paths that are no longer files', async () => {
      mocks.storage.stat.mockRejectedValue(new Error('ENOENT'));

      await expect(sut.handleSyncFiles({ paths: [filePath] })).resolves.toBe(JobStatus.Success);

      expect(mocks.asset.getForFolderSync).not.toHaveBeenCalled();
      expect(mocks.asset.create).not.toHaveBeenCalled();
    });

    it('should import a new file and create its event album', async () => {
      const asset = AssetFactory.create({ originalPath: filePath, ownerId: userStub.admin.id });
      mocks.storage.stat.mockResolvedValue(fileStats);
      mocks.asset.getForFolderSync.mockResolvedValue(void 0);
      mocks.asset.getByChecksum.mockResolvedValue(void 0);
      mocks.asset.create.mockResolvedValue(asset);
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([membership({ id: asset.id, originalPath: filePath })]);
      mocks.album.getByFolderPath.mockResolvedValue(void 0);
      mocks.album.create.mockResolvedValue({ id: 'album-1' } as any);

      await expect(sut.handleSyncFiles({ paths: [filePath] })).resolves.toBe(JobStatus.Success);

      expect(mocks.asset.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ownerId: userStub.admin.id,
          libraryId: null,
          originalPath: filePath,
          originalFileName: 'P1040320.JPG',
          fileCreatedAt: mtime,
          fileModifiedAt: mtime,
          localDateTime: mtime,
          type: AssetType.Image,
        }),
      );
      expect(mocks.user.updateUsage).toHaveBeenCalledWith(userStub.admin.id, 1234);
      expect(mocks.job.queue).toHaveBeenCalledWith({
        name: JobName.SidecarCheck,
        data: { id: asset.id, source: 'upload' },
      });
      expect(mocks.album.create).toHaveBeenCalledWith(
        { albumName: '2014-08-05 PR_Bundescamp', folderPath: eventFolder, order: AssetOrder.Asc },
        [],
        [{ userId: userStub.admin.id, role: AlbumUserRole.Owner }],
        userStub.admin.id,
      );
      expect(mocks.album.addAssetIds).toHaveBeenCalledWith('album-1', [asset.id]);
      expect(mocks.album.removeAssetIds).not.toHaveBeenCalled();
    });

    it('should relocate an asset whose file was moved', async () => {
      const oldPath = `${root}/staging/Camera/P1040320.JPG`;
      const asset = AssetFactory.create({ originalPath: oldPath, isOffline: true, ownerId: userStub.admin.id });
      mocks.storage.stat.mockResolvedValue(fileStats);
      mocks.asset.getForFolderSync.mockResolvedValue(void 0);
      mocks.asset.getByChecksum.mockResolvedValue(asset);
      mocks.storage.checkFileExists.mockResolvedValue(false);
      mocks.album.getByFolderPath.mockResolvedValue({
        id: 'album-1',
        albumName: 'PR_Bundescamp',
        folderPath: eventFolder,
      });
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([membership({ id: asset.id, originalPath: filePath })]);

      await expect(sut.handleSyncFiles({ paths: [filePath] })).resolves.toBe(JobStatus.Success);

      expect(mocks.asset.update).toHaveBeenCalledWith({
        id: asset.id,
        originalPath: filePath,
        originalFileName: 'P1040320.JPG',
      });
      expect(mocks.asset.setOnline).toHaveBeenCalledWith([asset.id]);
      expect(mocks.job.queue).toHaveBeenCalledWith({ name: JobName.SidecarCheck, data: { id: asset.id } });
      expect(mocks.asset.create).not.toHaveBeenCalled();
      expect(mocks.album.addAssetIds).toHaveBeenCalledWith('album-1', [asset.id]);
    });

    it('should skip a file identical to an existing file', async () => {
      const asset = AssetFactory.create({ originalPath: `${root}/2014/2014-02-24 Other/P1040320.JPG` });
      mocks.storage.stat.mockResolvedValue(fileStats);
      mocks.asset.getForFolderSync.mockResolvedValue(void 0);
      mocks.asset.getByChecksum.mockResolvedValue(asset);
      mocks.storage.checkFileExists.mockResolvedValue(true);

      await expect(sut.handleSyncFiles({ paths: [filePath] })).resolves.toBe(JobStatus.Success);

      expect(mocks.asset.update).not.toHaveBeenCalled();
      expect(mocks.asset.create).not.toHaveBeenCalled();
      expect(mocks.asset.getMainAlbumMemberships).toHaveBeenCalledWith([]);
    });

    it('should refresh an asset whose file changed', async () => {
      const asset = { id: 'asset-1', originalPath: filePath, isOffline: false, fileModifiedAt: new Date(1) };
      mocks.storage.stat.mockResolvedValue(fileStats);
      mocks.asset.getForFolderSync.mockResolvedValue({ ...asset, ownerId: userStub.admin.id });

      await expect(sut.handleSyncFiles({ paths: [filePath] })).resolves.toBe(JobStatus.Success);

      expect(mocks.crypto.hashFile).toHaveBeenCalledWith(filePath);
      expect(mocks.asset.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'asset-1', fileModifiedAt: mtime }),
      );
      expect(mocks.job.queue).toHaveBeenCalledWith({
        name: JobName.SidecarCheck,
        data: { id: 'asset-1', source: 'upload' },
      });
    });

    it('should not touch an unchanged asset', async () => {
      mocks.storage.stat.mockResolvedValue(fileStats);
      mocks.asset.getForFolderSync.mockResolvedValue({
        id: 'asset-1',
        ownerId: userStub.admin.id,
        originalPath: filePath,
        isOffline: false,
        fileModifiedAt: mtime,
      });

      await expect(sut.handleSyncFiles({ paths: [filePath] })).resolves.toBe(JobStatus.Success);

      expect(mocks.crypto.hashFile).not.toHaveBeenCalled();
      expect(mocks.asset.update).not.toHaveBeenCalled();
      expect(mocks.job.queue).not.toHaveBeenCalled();
    });
  });

  describe('main album reconciliation', () => {
    it('should rename the event album when its folder was renamed', async () => {
      const newPath = `${root}/2014/2014-08-05 Bundescamp/P1040320.JPG`;
      mocks.storage.stat.mockResolvedValue(fileStats);
      mocks.asset.getForFolderSync.mockResolvedValue({
        id: 'asset-1',
        ownerId: userStub.admin.id,
        originalPath: newPath,
        isOffline: false,
        fileModifiedAt: mtime,
      });
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([
        membership({
          id: 'asset-1',
          originalPath: newPath,
          mainAlbums: [{ albumId: 'album-1', folderPath: eventFolder }],
        }),
      ]);
      mocks.album.getByFolderPath.mockResolvedValue(void 0);
      mocks.storage.checkFileExists.mockResolvedValue(false);

      await sut.handleSyncFiles({ paths: [newPath] });

      expect(mocks.storage.checkFileExists).toHaveBeenCalledWith(`${root}/${eventFolder}`);
      expect(mocks.album.updateFolder).toHaveBeenCalledWith('album-1', {
        folderPath: '2014/2014-08-05 Bundescamp',
        albumName: '2014-08-05 Bundescamp',
      });
      expect(mocks.album.create).not.toHaveBeenCalled();
      expect(mocks.album.addAssetIds).toHaveBeenCalledWith('album-1', ['asset-1']);
      expect(mocks.album.removeAssetIds).not.toHaveBeenCalled();
    });

    it('should create a new event album when the old folder still exists', async () => {
      const newPath = `${root}/2014/2014-08-06 Day trip/P1040320.JPG`;
      mocks.storage.stat.mockResolvedValue(fileStats);
      mocks.asset.getForFolderSync.mockResolvedValue({
        id: 'asset-1',
        ownerId: userStub.admin.id,
        originalPath: newPath,
        isOffline: false,
        fileModifiedAt: mtime,
      });
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([
        membership({
          id: 'asset-1',
          originalPath: newPath,
          mainAlbums: [{ albumId: 'album-1', folderPath: eventFolder }],
        }),
      ]);
      mocks.album.getByFolderPath.mockResolvedValue(void 0);
      mocks.storage.checkFileExists.mockResolvedValue(true);
      mocks.album.create.mockResolvedValue({ id: 'album-2' } as any);

      await sut.handleSyncFiles({ paths: [newPath] });

      expect(mocks.album.updateFolder).not.toHaveBeenCalled();
      expect(mocks.album.addAssetIds).toHaveBeenCalledWith('album-2', ['asset-1']);
      expect(mocks.album.removeAssetIds).toHaveBeenCalledWith('album-1', ['asset-1']);
    });

    it('should remove an asset that moved from its event into the staging folder', async () => {
      const newPath = `${root}/staging/Camera/P1040320.JPG`;
      mocks.storage.stat.mockResolvedValue(fileStats);
      mocks.asset.getForFolderSync.mockResolvedValue({
        id: 'asset-1',
        ownerId: userStub.admin.id,
        originalPath: newPath,
        isOffline: false,
        fileModifiedAt: mtime,
      });
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([
        membership({
          id: 'asset-1',
          originalPath: newPath,
          mainAlbums: [{ albumId: 'album-1', folderPath: eventFolder }],
        }),
      ]);

      await sut.handleSyncFiles({ paths: [newPath] });

      expect(mocks.album.create).not.toHaveBeenCalled();
      expect(mocks.album.addAssetIds).not.toHaveBeenCalled();
      expect(mocks.album.removeAssetIds).toHaveBeenCalledWith('album-1', ['asset-1']);
    });

    it('should skip ignored files', async () => {
      const ignoredPath = `${root}/admin/2025/01/01/IMG_1.jpg`;
      mocks.review.getIgnoredFiles.mockResolvedValue([ignoredPath]);

      await sut.handleSyncFiles({ paths: [ignoredPath] });

      expect(mocks.storage.stat).not.toHaveBeenCalled();
      expect(mocks.asset.getForFolderSync).not.toHaveBeenCalled();
    });

    it('should add an asset in a nested folder to every parent album', async () => {
      const nestedPath = `${root}/2026/family/kids/photo.jpg`;
      mocks.storage.stat.mockResolvedValue(fileStats);
      mocks.asset.getForFolderSync.mockResolvedValue({
        id: 'asset-1',
        ownerId: userStub.admin.id,
        originalPath: nestedPath,
        isOffline: false,
        fileModifiedAt: mtime,
      });
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([membership({ id: 'asset-1', originalPath: nestedPath })]);
      mocks.album.getByFolderPath.mockImplementation((folderPath) =>
        Promise.resolve(folderPath === '2026/family' ? { id: 'family', albumName: 'family', folderPath } : undefined),
      );
      mocks.album.create.mockResolvedValue({ id: 'kids' } as any);

      await sut.handleSyncFiles({ paths: [nestedPath] });

      expect(mocks.album.create).toHaveBeenCalledTimes(1);
      expect(mocks.album.create).toHaveBeenCalledWith(
        expect.objectContaining({ albumName: 'kids', folderPath: '2026/family/kids' }),
        [],
        expect.any(Array),
        userStub.admin.id,
      );
      expect(mocks.album.addAssetIds).toHaveBeenCalledWith('family', ['asset-1']);
      expect(mocks.album.addAssetIds).toHaveBeenCalledWith('kids', ['asset-1']);
    });

    it('should not create albums for folders managed by the storage template', async () => {
      const uploadPath = `${root}/admin/2026/01/05/photo.jpg`;
      mocks.user.getList.mockResolvedValue([{ ...userStub.admin, storageLabel: 'admin' } as any]);
      mocks.storage.stat.mockResolvedValue(fileStats);
      mocks.asset.getForFolderSync.mockResolvedValue({
        id: 'asset-1',
        ownerId: userStub.admin.id,
        originalPath: uploadPath,
        isOffline: false,
        fileModifiedAt: mtime,
      });
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([membership({ id: 'asset-1', originalPath: uploadPath })]);

      await sut.handleSyncFiles({ paths: [uploadPath] });

      expect(mocks.album.getByFolderPath).not.toHaveBeenCalled();
      expect(mocks.album.addAssetIds).not.toHaveBeenCalled();
    });

    it('should ignore assets of other users', async () => {
      mocks.storage.stat.mockResolvedValue(fileStats);
      mocks.asset.getForFolderSync.mockResolvedValue({
        id: 'asset-1',
        ownerId: userStub.user1.id,
        originalPath: filePath,
        isOffline: false,
        fileModifiedAt: mtime,
      });
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([
        membership({ id: 'asset-1', ownerId: userStub.user1.id, originalPath: filePath }),
      ]);

      await sut.handleSyncFiles({ paths: [filePath] });

      expect(mocks.album.getByFolderPath).not.toHaveBeenCalled();
      expect(mocks.album.addAssetIds).not.toHaveBeenCalled();
    });
  });

  describe('handleRemove', () => {
    it('should move an asset to the trash when its file is gone', async () => {
      mocks.asset.getForFolderSync.mockResolvedValue({
        id: 'asset-1',
        ownerId: userStub.admin.id,
        originalPath: filePath,
        isOffline: false,
        fileModifiedAt: mtime,
      });
      mocks.storage.checkFileExists.mockResolvedValue(false);

      await expect(sut.handleRemove({ paths: [filePath] })).resolves.toBe(JobStatus.Success);

      expect(mocks.asset.setOffline).toHaveBeenCalledWith(['asset-1'], expect.any(Date));
    });

    it('should keep an asset whose file is back', async () => {
      mocks.asset.getForFolderSync.mockResolvedValue({
        id: 'asset-1',
        ownerId: userStub.admin.id,
        originalPath: filePath,
        isOffline: false,
        fileModifiedAt: mtime,
      });
      mocks.storage.checkFileExists.mockResolvedValue(true);

      await sut.handleRemove({ paths: [filePath] });

      expect(mocks.asset.setOffline).not.toHaveBeenCalled();
    });

    it('should ignore unknown paths', async () => {
      mocks.asset.getForFolderSync.mockResolvedValue(void 0);

      await sut.handleRemove({ paths: [filePath] });

      expect(mocks.asset.setOffline).not.toHaveBeenCalled();
    });
  });

  describe('handleQueueAll', () => {
    beforeEach(() => {
      mocks.storage.stat.mockResolvedValue({ isDirectory: () => true } as Stats);
      mocks.asset.streamMainAlbumMemberships.mockReturnValue(makeStream([]));
      mocks.album.getStaleMainAlbums.mockResolvedValue([]);
      mocks.album.getMainAlbums.mockResolvedValue([]);
    });

    it('should skip when there is no admin', async () => {
      mocks.user.getAdmin.mockResolvedValue(void 0);

      await expect(sut.handleQueueAll()).resolves.toBe(JobStatus.Skipped);

      expect(mocks.storage.walkOrdered).not.toHaveBeenCalled();
    });

    it('should skip when the library folder is missing', async () => {
      mocks.storage.stat.mockRejectedValue(new Error('ENOENT'));

      await expect(sut.handleQueueAll()).resolves.toBe(JobStatus.Skipped);

      expect(mocks.storage.walkOrdered).not.toHaveBeenCalled();
    });

    it('should import new files and trash missing ones', async () => {
      const newFile = `${root}/2014/2014-02-24 PF_Wintercamp/a.jpg`;
      const missing = `${root}/2014/2014-02-24 PF_Wintercamp/b.jpg`;
      const kept = `${root}/2014/2014-02-24 PF_Wintercamp/c.jpg`;
      mocks.storage.walkOrdered.mockReturnValue(
        makeStream([{ files: [newFile, kept], modified: [mtime.valueOf(), mtime.valueOf()] }]),
      );
      mocks.asset.streamFolderSyncScan.mockReturnValue(makeStream([[scanAsset(missing), scanAsset(kept)]]));

      await expect(sut.handleQueueAll()).resolves.toBe(JobStatus.Success);

      expect(mocks.storage.walkOrdered).toHaveBeenCalledWith(
        expect.objectContaining({ pathsToCrawl: [root], includeHidden: false }),
      );
      expect(mocks.job.queue).toHaveBeenCalledWith({ name: JobName.FolderSyncFiles, data: { paths: [newFile] } });
      expect(mocks.asset.setOffline).toHaveBeenCalledWith([missing], expect.any(Date));
      expect(mocks.asset.setOnline).not.toHaveBeenCalled();
    });

    it('should queue changed files for a refresh', async () => {
      const changed = `${root}/2014/2014-02-24 PF_Wintercamp/a.jpg`;
      mocks.storage.walkOrdered.mockReturnValue(makeStream([{ files: [changed], modified: [mtime.valueOf() + 1] }]));
      mocks.asset.streamFolderSyncScan.mockReturnValue(makeStream([[scanAsset(changed, { id: 'asset-1' })]]));
      mocks.asset.getByIds.mockResolvedValue([AssetFactory.create({ id: 'asset-1', originalPath: changed })]);

      await sut.handleQueueAll();

      expect(mocks.asset.getByIds).toHaveBeenCalledWith(['asset-1']);
      expect(mocks.job.queue).toHaveBeenCalledWith({ name: JobName.FolderSyncFiles, data: { paths: [changed] } });
    });

    it('should rename main albums to their folder names', async () => {
      mocks.storage.walkOrdered.mockReturnValue(makeStream([]));
      mocks.asset.streamFolderSyncScan.mockReturnValue(makeStream([]));
      mocks.album.getMainAlbums.mockResolvedValue([
        { id: 'album-1', albumName: 'PR_Bundescamp', folderPath: eventFolder },
        { id: 'album-2', albumName: 'family', folderPath: '2026/family' },
      ]);

      await sut.handleQueueAll();

      expect(mocks.album.updateName).toHaveBeenCalledTimes(1);
      expect(mocks.album.updateName).toHaveBeenCalledWith('album-1', '2014-08-05 PR_Bundescamp');
    });

    it('should delete main albums whose folder is gone', async () => {
      mocks.storage.walkOrdered.mockReturnValue(makeStream([]));
      mocks.asset.streamFolderSyncScan.mockReturnValue(makeStream([]));
      mocks.album.getStaleMainAlbums.mockResolvedValue([
        { id: 'album-1', folderPath: eventFolder },
        { id: 'album-2', folderPath: '2015/2015-01-02 PR Wintercamp' },
      ]);
      mocks.storage.checkFileExists.mockImplementation((path) => Promise.resolve(path.endsWith('Wintercamp')));

      await sut.handleQueueAll();

      expect(mocks.album.delete).toHaveBeenCalledTimes(1);
      expect(mocks.album.delete).toHaveBeenCalledWith('album-1');
    });
  });
});
