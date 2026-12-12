import { BadRequestException } from '@nestjs/common';
import { BulkIdErrorReason } from 'src/dtos/asset-ids.response.dto.js';
import { AlbumUserRole, AssetOrder, AssetPathType, AssetStatus, DatabaseLock } from 'src/enum.js';
import { AlbumService } from 'src/services/album.service.js';
import { AlbumFactory } from 'test/factories/album.factory.js';
import { AssetFactory } from 'test/factories/asset.factory.js';
import { AuthFactory } from 'test/factories/auth.factory.js';
import { UserFactory } from 'test/factories/user.factory.js';
import { getForAlbum, getForStorageTemplate } from 'test/mappers.js';
import { ServiceMocks, newTestService } from 'test/utils.js';

const root = '/data/library';
const eventFolder = '2014/2014-08-05 PR_Bundescamp';

describe('AlbumService main albums', () => {
  let sut: AlbumService;
  let mocks: ServiceMocks;
  let moveFile: ReturnType<typeof vitest.fn>;

  const admin = UserFactory.create({ isAdmin: true });
  const auth = AuthFactory.create(admin);

  const newEvent = (folderPath = eventFolder) =>
    AlbumFactory.from({ folderPath, albumName: folderPath.split('/', 2)[1] })
      .owner(admin)
      .build();

  const newAsset = (originalPath: string) =>
    AssetFactory.from({ originalPath, ownerId: admin.id }).exif({ fileSizeInByte: 1234 }).build();

  beforeEach(() => {
    ({ sut, mocks } = newTestService(AlbumService));
    mocks.album.getMetadataForIds.mockResolvedValue([]);
    mocks.user.getAdmin.mockResolvedValue(admin as any);
    mocks.user.getList.mockResolvedValue([]);
    mocks.album.getSubfolderAlbums.mockResolvedValue([]);
    moveFile = vitest.fn().mockResolvedValue(void 0);
    (sut as any).storageCore.moveFile = moveFile;
  });

  describe('create', () => {
    it('should create an event folder and album', async () => {
      const album = newEvent();
      mocks.album.getByFolderPath.mockResolvedValue(void 0);
      mocks.album.create.mockResolvedValue(getForAlbum(album));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));

      await sut.create(auth, { albumName: 'PR_Bundescamp', eventDate: '2014-08-05' });

      expect(mocks.database.withLock).toHaveBeenCalledWith(DatabaseLock.FolderSyncEvents, expect.any(Function));
      expect(mocks.storage.mkdirSync).toHaveBeenCalledWith(`${root}/${eventFolder}`);
      expect(mocks.album.create).toHaveBeenCalledWith(
        {
          albumName: '2014-08-05 PR_Bundescamp',
          description: undefined,
          folderPath: eventFolder,
          order: AssetOrder.Asc,
        },
        [],
        [{ userId: admin.id, role: AlbumUserRole.Owner }],
        admin.id,
      );
    });

    it('should sanitize the event name', async () => {
      const album = newEvent('2014/2014-08-05 Camp');
      mocks.album.getByFolderPath.mockResolvedValue(void 0);
      mocks.album.create.mockResolvedValue(getForAlbum(album));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));

      await sut.create(auth, { albumName: '  ../Camp  ', eventDate: '2014-08-05' });

      expect(mocks.storage.mkdirSync).toHaveBeenCalledWith(`${root}/2014/2014-08-05 Camp`);
    });

    it('should only allow the admin to create events', async () => {
      const user = UserFactory.create();

      await expect(
        sut.create(AuthFactory.create(user), { albumName: 'Trip', eventDate: '2014-08-05' }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(mocks.album.create).not.toHaveBeenCalled();
    });

    it('should reject an event that already exists', async () => {
      mocks.album.getByFolderPath.mockResolvedValue({
        id: 'album-1',
        albumName: 'PR_Bundescamp',
        folderPath: eventFolder,
      });

      await expect(sut.create(auth, { albumName: 'PR_Bundescamp', eventDate: '2014-08-05' })).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(mocks.storage.mkdirSync).not.toHaveBeenCalled();
      expect(mocks.album.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should rename the event folder', async () => {
      const album = newEvent();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.getByFolderPath.mockResolvedValue(void 0);
      mocks.storage.checkFileExists.mockImplementation((path) => Promise.resolve(path === `${root}/${eventFolder}`));
      mocks.album.update.mockResolvedValue(getForAlbum(album));

      await sut.update(auth, album.id, { albumName: 'Bundescamp' });

      expect(mocks.storage.rename).toHaveBeenCalledWith(`${root}/${eventFolder}`, `${root}/2014/2014-08-05 Bundescamp`);
      expect(mocks.asset.replacePathPrefix).toHaveBeenCalledWith(
        `${root}/${eventFolder}/`,
        `${root}/2014/2014-08-05 Bundescamp/`,
      );
      expect(mocks.album.replaceFolderPathPrefix).toHaveBeenCalledWith(eventFolder, '2014/2014-08-05 Bundescamp');
      expect(mocks.album.updateFolder).toHaveBeenCalledWith(album.id, {
        folderPath: '2014/2014-08-05 Bundescamp',
        albumName: '2014-08-05 Bundescamp',
      });
      expect(mocks.album.update).toHaveBeenCalledWith(
        album.id,
        expect.objectContaining({ albumName: '2014-08-05 Bundescamp' }),
        admin.id,
      );
    });

    it('should take the event date from a renamed folder name', async () => {
      const album = newEvent();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.getByFolderPath.mockResolvedValue(void 0);
      mocks.storage.checkFileExists.mockImplementation((path) => Promise.resolve(path === `${root}/${eventFolder}`));
      mocks.album.update.mockResolvedValue(getForAlbum(album));

      await sut.update(auth, album.id, { albumName: '2015-08-06 Bundescamp' });

      expect(mocks.storage.rename).toHaveBeenCalledWith(`${root}/${eventFolder}`, `${root}/2015/2015-08-06 Bundescamp`);
    });

    it('should keep the event folder when the name is unchanged', async () => {
      const album = newEvent();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.update.mockResolvedValue(getForAlbum(album));

      await sut.update(auth, album.id, { albumName: album.albumName, description: 'Great camp' });

      expect(mocks.storage.rename).not.toHaveBeenCalled();
      expect(mocks.album.updateFolder).not.toHaveBeenCalled();
    });

    it('should move the event folder to a new date', async () => {
      const album = newEvent();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.getByFolderPath.mockResolvedValue(void 0);
      mocks.storage.checkFileExists.mockImplementation((path) => Promise.resolve(path === `${root}/${eventFolder}`));
      mocks.album.update.mockResolvedValue(getForAlbum(album));

      await sut.update(auth, album.id, { eventDate: '2015-08-05' });

      expect(mocks.storage.mkdirSync).toHaveBeenCalledWith(`${root}/2015`);
      expect(mocks.storage.rename).toHaveBeenCalledWith(
        `${root}/${eventFolder}`,
        `${root}/2015/2015-08-05 PR_Bundescamp`,
      );
    });

    it('should not rename when the target folder exists', async () => {
      const album = newEvent();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.getByFolderPath.mockResolvedValue(void 0);
      mocks.storage.checkFileExists.mockResolvedValue(true);

      await expect(sut.update(auth, album.id, { albumName: 'Bundescamp' })).rejects.toBeInstanceOf(BadRequestException);

      expect(mocks.storage.rename).not.toHaveBeenCalled();
      expect(mocks.album.update).not.toHaveBeenCalled();
    });

    it('should rename the last folder of other main albums', async () => {
      const album = AlbumFactory.from({ folderPath: '2026/family', albumName: 'family' }).owner(admin).build();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.getByFolderPath.mockResolvedValue(void 0);
      mocks.storage.checkFileExists.mockImplementation((path) => Promise.resolve(path === `${root}/2026/family`));
      mocks.album.update.mockResolvedValue(getForAlbum(album));

      await sut.update(auth, album.id, { albumName: 'Familie' });

      expect(mocks.storage.rename).toHaveBeenCalledWith(`${root}/2026/family`, `${root}/2026/Familie`);
      expect(mocks.album.replaceFolderPathPrefix).toHaveBeenCalledWith('2026/family', '2026/Familie');
      expect(mocks.album.updateFolder).toHaveBeenCalledWith(album.id, {
        folderPath: '2026/Familie',
        albumName: 'Familie',
      });
    });

    it('should refuse to rename top level main albums', async () => {
      const album = AlbumFactory.from({ folderPath: '2026', albumName: '2026' }).owner(admin).build();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));

      await expect(sut.update(auth, album.id, { albumName: 'Other' })).rejects.toBeInstanceOf(BadRequestException);

      expect(mocks.storage.rename).not.toHaveBeenCalled();
    });

    it('should keep a top level main album when only the description changes', async () => {
      const album = AlbumFactory.from({ folderPath: 'staging', albumName: 'Inbox' }).owner(admin).build();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.update.mockResolvedValue(getForAlbum(album));

      await sut.update(auth, album.id, { albumName: 'Inbox', description: 'Unsorted' });

      expect(mocks.storage.rename).not.toHaveBeenCalled();
      expect(mocks.album.update).toHaveBeenCalledWith(
        album.id,
        expect.objectContaining({ albumName: 'Inbox', description: 'Unsorted' }),
        admin.id,
      );
    });

    it('should not touch the disk for regular albums', async () => {
      const album = AlbumFactory.from().owner(admin).build();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.update.mockResolvedValue(getForAlbum(album));

      await sut.update(auth, album.id, { albumName: 'New name' });

      expect(mocks.storage.rename).not.toHaveBeenCalled();
      expect(mocks.album.updateFolder).not.toHaveBeenCalled();
    });
  });

  describe('addAssets', () => {
    it('should move the files into the event folder', async () => {
      const album = newEvent();
      const asset = newAsset(`${root}/staging/Camera/IMG_1.jpg`);
      const newPath = `${root}/${eventFolder}/IMG_1.jpg`;
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([asset.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.assetJob.getForStorageTemplateJob.mockResolvedValue(getForStorageTemplate(asset));
      mocks.storage.checkFileExists.mockResolvedValueOnce(false).mockResolvedValue(true);
      mocks.album.getByFolderPath.mockResolvedValue({
        id: album.id,
        albumName: album.albumName,
        folderPath: eventFolder,
      });
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([
        {
          id: asset.id,
          ownerId: admin.id,
          originalPath: newPath,
          mainAlbums: [{ albumId: 'old-event', folderPath: '2014/2014-01-01' }],
        },
      ]);

      await expect(sut.addAssets(auth, album.id, { ids: [asset.id] })).resolves.toEqual([
        { id: asset.id, success: true },
      ]);

      expect(moveFile).toHaveBeenCalledWith({
        entityId: asset.id,
        pathType: AssetPathType.Original,
        oldPath: asset.originalPath,
        newPath,
        assetInfo: { sizeInBytes: 1234, checksum: asset.checksum },
      });
      expect(mocks.album.removeAssetIds).toHaveBeenCalledWith('old-event', [asset.id]);
      expect(mocks.album.addAssetIds).toHaveBeenCalledWith(album.id, [asset.id]);
    });

    it('should pick a free filename', async () => {
      const album = newEvent();
      const asset = newAsset(`${root}/staging/IMG_1.jpg`);
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([asset.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.assetJob.getForStorageTemplateJob.mockResolvedValue(getForStorageTemplate(asset));
      mocks.storage.checkFileExists.mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValue(true);

      await sut.addAssets(auth, album.id, { ids: [asset.id] });

      expect(moveFile).toHaveBeenCalledWith(expect.objectContaining({ newPath: `${root}/${eventFolder}/IMG_1+1.jpg` }));
    });

    it('should not move assets of other users', async () => {
      const album = newEvent();
      const asset = AssetFactory.from({ originalPath: `${root}/staging/IMG_1.jpg` })
        .exif({ fileSizeInByte: 1 })
        .build();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([asset.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.assetJob.getForStorageTemplateJob.mockResolvedValue(getForStorageTemplate(asset));

      await expect(sut.addAssets(auth, album.id, { ids: [asset.id] })).resolves.toEqual([
        { id: asset.id, success: false, error: BulkIdErrorReason.UNKNOWN },
      ]);

      expect(moveFile).not.toHaveBeenCalled();
      expect(mocks.album.addAssetIds).not.toHaveBeenCalled();
    });

    it('should report assets without permission', async () => {
      const album = newEvent();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set());
      mocks.album.getById.mockResolvedValue(getForAlbum(album));

      await expect(sut.addAssets(auth, album.id, { ids: ['asset-1'] })).resolves.toEqual([
        { id: 'asset-1', success: false, error: BulkIdErrorReason.NO_PERMISSION },
      ]);
    });
  });

  describe('addAssetsToAlbums', () => {
    it('should reject moving assets into two events', async () => {
      const [event1, event2] = [newEvent(), newEvent('2015/2015-01-02 PR Wintercamp')];
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([event1.id, event2.id]));
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set(['asset-1']));
      mocks.album.getById.mockImplementation((id) =>
        Promise.resolve(getForAlbum(id === event1.id ? event1 : event2) as any),
      );
      mocks.album.getAssetIds.mockResolvedValue(new Set());

      await expect(
        sut.addAssetsToAlbums(auth, { albumIds: [event1.id, event2.id], assetIds: ['asset-1'] }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('removeAssets', () => {
    it('should move the files to the staging folder', async () => {
      const album = newEvent();
      const asset = newAsset(`${root}/${eventFolder}/IMG_1.jpg`);
      const newPath = `${root}/staging/IMG_1.jpg`;
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([asset.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.getAssetIds.mockResolvedValue(new Set([asset.id]));
      mocks.assetJob.getForStorageTemplateJob.mockResolvedValue(getForStorageTemplate(asset));
      mocks.storage.checkFileExists.mockResolvedValueOnce(false).mockResolvedValue(true);
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([
        {
          id: asset.id,
          ownerId: admin.id,
          originalPath: newPath,
          mainAlbums: [{ albumId: album.id, folderPath: eventFolder }],
        },
      ]);

      await expect(sut.removeAssets(auth, album.id, { ids: [asset.id, 'other'] })).resolves.toEqual([
        { id: asset.id, success: true },
        { id: 'other', success: false, error: BulkIdErrorReason.NO_PERMISSION },
      ]);

      expect(moveFile).toHaveBeenCalledWith(expect.objectContaining({ oldPath: asset.originalPath, newPath }));
      expect(mocks.album.removeAssetIds).toHaveBeenCalledWith(album.id, [asset.id]);
      expect(mocks.album.addAssetIds).not.toHaveBeenCalled();
    });
  });

  describe('dissolve', () => {
    const folder = `${root}/${eventFolder}`;

    const mockFreeTarget = () => {
      let isTargetChecked = false;
      mocks.storage.checkFileExists.mockImplementation((file) => {
        if (file === folder) {
          return Promise.resolve(false);
        }
        if (!isTargetChecked) {
          isTargetChecked = true;
          return Promise.resolve(false);
        }
        return Promise.resolve(true);
      });
    };

    it('should move the photos to review and delete the album and its folder', async () => {
      const album = newEvent();
      const asset = newAsset(`${folder}/IMG_1.jpg`);
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([asset.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.getAllAssetIds.mockResolvedValue([asset.id]);
      mocks.assetJob.getForStorageTemplateJob.mockResolvedValue(getForStorageTemplate(asset));
      mocks.asset.getMainAlbumMemberships.mockResolvedValue([]);
      mockFreeTarget();

      await sut.dissolve(auth, album.id);

      expect(moveFile).toHaveBeenCalledWith(
        expect.objectContaining({ oldPath: asset.originalPath, newPath: `${root}/staging/IMG_1.jpg` }),
      );
      expect(mocks.asset.updateAll).not.toHaveBeenCalled();
      expect(mocks.storage.removeEmptyDirs).toHaveBeenCalledWith(folder, true);
      expect(mocks.album.delete).toHaveBeenCalledWith(album.id);
    });

    it('should keep the album when a photo cannot be moved', async () => {
      const album = newEvent();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set());
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.getAllAssetIds.mockResolvedValue(['asset-1']);

      await expect(sut.dissolve(auth, album.id)).rejects.toBeInstanceOf(BadRequestException);

      expect(mocks.storage.removeEmptyDirs).not.toHaveBeenCalled();
      expect(mocks.album.delete).not.toHaveBeenCalled();
    });

    it('should only dissolve main albums', async () => {
      const album = AlbumFactory.from().owner(admin).build();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));

      await expect(sut.dissolve(auth, album.id)).rejects.toBeInstanceOf(BadRequestException);

      expect(mocks.album.delete).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('should trash the photos of the event', async () => {
      const album = newEvent();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set(['asset-1']));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.getAllAssetIds.mockResolvedValue(['asset-1']);

      await sut.delete(auth, album.id);

      expect(mocks.asset.updateAll).toHaveBeenCalledWith(['asset-1'], {
        deletedAt: expect.any(Date),
        status: AssetStatus.Trashed,
      });
      expect(mocks.event.emit).toHaveBeenCalledWith('AssetTrashAll', { assetIds: ['asset-1'], userId: admin.id });
      expect(mocks.storage.removeEmptyDirs).toHaveBeenCalledWith(`${root}/${eventFolder}`, true);
      expect(mocks.album.delete).toHaveBeenCalledWith(album.id);
    });

    it('should delete the photos right away when the trash is disabled', async () => {
      const album = newEvent();
      mocks.systemMetadata.get.mockResolvedValue({ trash: { enabled: false } });
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set(['asset-1']));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.getAllAssetIds.mockResolvedValue(['asset-1']);

      await sut.delete(auth, album.id);

      expect(mocks.asset.updateAll).toHaveBeenCalledWith(['asset-1'], {
        deletedAt: expect.any(Date),
        status: AssetStatus.Deleted,
      });
      expect(mocks.event.emit).toHaveBeenCalledWith('AssetDeleteAll', { assetIds: ['asset-1'], userId: admin.id });
    });

    it('should delete the albums of subfolders', async () => {
      const album = AlbumFactory.from({ folderPath: '2026/family', albumName: 'family' }).owner(admin).build();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));
      mocks.album.getAllAssetIds.mockResolvedValue([]);
      mocks.album.getSubfolderAlbums.mockResolvedValue([{ id: 'kids', folderPath: '2026/family/kids' }]);

      await sut.delete(auth, album.id);

      expect(mocks.album.getSubfolderAlbums).toHaveBeenCalledWith('2026/family');
      expect(mocks.album.delete).toHaveBeenCalledWith('kids');
      expect(mocks.album.delete).toHaveBeenCalledWith(album.id);
    });

    it('should not trash photos of a regular album', async () => {
      const album = AlbumFactory.from().owner(admin).build();
      mocks.access.album.checkOwnerAccess.mockResolvedValue(new Set([album.id]));
      mocks.album.getById.mockResolvedValue(getForAlbum(album));

      await sut.delete(auth, album.id);

      expect(mocks.asset.updateAll).not.toHaveBeenCalled();
      expect(mocks.album.delete).toHaveBeenCalledWith(album.id);
    });
  });
});
