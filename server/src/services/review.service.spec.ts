import { BadRequestException } from '@nestjs/common';
import { BulkIdErrorReason } from 'src/dtos/asset-ids.response.dto.js';
import { ReviewReasonType } from 'src/dtos/review.dto.js';
import { AssetPathType, ChecksumAlgorithm, JobName } from 'src/enum.js';
import { ReviewService } from 'src/services/review.service.js';
import { AssetFactory } from 'test/factories/asset.factory.js';
import { AuthFactory } from 'test/factories/auth.factory.js';
import { UserFactory } from 'test/factories/user.factory.js';
import { getForStorageTemplate } from 'test/mappers.js';
import { ServiceMocks, newTestService } from 'test/utils.js';

const root = '/data/library';
const target = '2025/2025-09-13 Hochzeit';

describe(ReviewService.name, () => {
  let sut: ReviewService;
  let mocks: ServiceMocks;
  let moveFile: ReturnType<typeof vitest.fn>;

  const admin = UserFactory.create({ isAdmin: true });
  const auth = AuthFactory.create(admin);

  const newAsset = (originalPath: string, isExternal = false) =>
    AssetFactory.from({ originalPath, ownerId: admin.id, isExternal }).exif({ fileSizeInByte: 1234 }).build();

  const analysisRow = (overrides: Record<string, unknown> = {}) => ({
    id: 'asset-1',
    ownerId: admin.id,
    fileCreatedAt: new Date('2025-09-13T12:00:00.000Z'),
    localDateTime: new Date('2025-09-13T14:00:00.000Z'),
    city: 'Stuttgart',
    state: null,
    country: 'Germany',
    caption: 'A bride and a groom in front of a church.',
    facesRecognizedAt: new Date(),
    embedding: null,
    hasPreview: true,
    people: [{ id: 'person-1', name: 'Anna' }],
    ...overrides,
  });

  beforeEach(() => {
    ({ sut, mocks } = newTestService(ReviewService));
    mocks.user.getAdmin.mockResolvedValue(admin as any);
    mocks.user.getList.mockResolvedValue([]);
    mocks.asset.getMainAlbumMemberships.mockResolvedValue([]);
    mocks.calendar.getEventsInRange.mockResolvedValue([]);
    mocks.calendar.getAll.mockResolvedValue([]);
    mocks.album.getMainAlbums.mockResolvedValue([]);
    mocks.caption.getForRender.mockResolvedValue([]);
    moveFile = vitest.fn().mockResolvedValue(void 0);
    (sut as any).storageCore.moveFile = moveFile;
  });

  describe('analyze', () => {
    it('should suggest names from calendar events, people and places', async () => {
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set(['asset-1']));
      mocks.review.getAssetsForAnalysis.mockResolvedValue([analysisRow()] as any);
      mocks.caption.getForRender.mockResolvedValue([
        {
          assetId: 'asset-1',
          caption: 'A bride and a groom in front of a church.',
          phrases: [{ phrase: 'A bride', boxes: [[0, 0, 0.5, 1]] }],
          faces: [{ name: 'Anna', x1: 0.1, y1: 0.1, x2: 0.2, y2: 0.2 }],
        },
      ]);
      mocks.calendar.getEventsInRange.mockResolvedValue([
        {
          id: 'event-1',
          title: 'Hochzeit Lisa & Tom',
          location: null,
          startAt: new Date('2025-09-13T00:00:00.000Z'),
          endAt: new Date('2025-09-14T00:00:00.000Z'),
          isAllDay: true,
          calendarName: 'Familie',
        },
      ]);

      const result = await sut.analyze(auth, { assetIds: ['asset-1'] });

      expect(result.date).toBe('2025-09-13');
      expect(result.suggestions[0]).toEqual({
        albumName: '2025-09-13 Hochzeit Lisa & Tom',
        folderPath: '2025/2025-09-13 Hochzeit Lisa & Tom',
        albumId: null,
        reasons: [{ type: ReviewReasonType.Calendar, label: 'Hochzeit Lisa & Tom' }],
      });
      expect(result.suggestions.map(({ albumName }) => albumName)).toEqual(
        expect.arrayContaining(['2025-09-13 Anna', '2025-09-13 Stuttgart', '2025-09-13']),
      );
      expect(result.people).toEqual([{ label: 'Anna', count: 1 }]);
      expect(result.captions).toEqual(['Anna and a groom in front of a church.']);
      expect(result.status).toMatchObject({ total: 1, withCaption: 1, withFaces: 1, withSmartSearch: 0 });
    });

    it('should offer an existing event of the same day first', async () => {
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set(['asset-1']));
      mocks.review.getAssetsForAnalysis.mockResolvedValue([analysisRow()] as any);
      mocks.album.getMainAlbums.mockResolvedValue([
        { id: 'album-1', albumName: '2025-09-13 Hochzeit', folderPath: target },
      ]);

      const result = await sut.analyze(auth, { assetIds: ['asset-1'] });

      expect(result.suggestions[0]).toMatchObject({ folderPath: target, albumId: 'album-1' });
    });

    it('should fail without accessible assets', async () => {
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set());
      mocks.review.getAssetsForAnalysis.mockResolvedValue([]);

      await expect(sut.analyze(auth, { assetIds: ['asset-1'] })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('sort', () => {
    it('should copy an upload and hide its original', async () => {
      const asset = newAsset(`${root}/admin/2025/09/13/IMG_1.jpg`);
      const newPath = `${root}/${target}/IMG_1.jpg`;
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([asset.id]));
      mocks.user.getList.mockResolvedValue([{ ...admin, storageLabel: 'admin' }] as any);
      mocks.assetJob.getForStorageTemplateJob.mockResolvedValue(getForStorageTemplate(asset));
      mocks.storage.checkFileExists.mockResolvedValue(false);
      mocks.storage.stat.mockResolvedValue({ atime: new Date(), mtime: new Date() } as any);
      mocks.album.getByFolderPath.mockResolvedValue({
        id: 'album-1',
        albumName: '2025-09-13 Hochzeit',
        folderPath: target,
      });

      const result = await sut.sort(auth, { assetIds: [asset.id, 'other'], folderPath: target });

      expect(mocks.storage.copyFile).toHaveBeenCalledWith(asset.originalPath, newPath);
      expect(mocks.asset.update).toHaveBeenCalledWith({ id: asset.id, originalPath: newPath });
      expect(mocks.review.addIgnoredFiles).toHaveBeenCalledWith([asset.originalPath]);
      expect(moveFile).not.toHaveBeenCalled();
      expect(result).toEqual({
        albumId: 'album-1',
        folderPath: target,
        results: [
          { id: asset.id, success: true },
          { id: 'other', success: false, error: BulkIdErrorReason.NO_PERMISSION },
        ],
      });
    });

    it('should turn an external asset into a library asset', async () => {
      const asset = newAsset('/mnt/photos/IMG_2.jpg', true);
      const checksum = Buffer.from('new-checksum');
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([asset.id]));
      mocks.assetJob.getForStorageTemplateJob.mockResolvedValue(getForStorageTemplate(asset));
      mocks.crypto.hashFile.mockResolvedValue(checksum);
      mocks.asset.getByChecksum.mockResolvedValue(void 0);
      mocks.storage.checkFileExists.mockResolvedValue(false);
      mocks.storage.stat.mockResolvedValue({ atime: new Date(), mtime: new Date() } as any);

      await sut.sort(auth, { assetIds: [asset.id], folderPath: target });

      expect(mocks.asset.update).toHaveBeenCalledWith({
        id: asset.id,
        originalPath: `${root}/${target}/IMG_2.jpg`,
        libraryId: null,
        isExternal: false,
        checksum,
        checksumAlgorithm: ChecksumAlgorithm.sha1File,
      });
      expect(mocks.review.addIgnoredFiles).toHaveBeenCalledWith(['/mnt/photos/IMG_2.jpg']);
    });

    it('should forget an external duplicate and sort the existing asset', async () => {
      const external = newAsset('/mnt/photos/IMG_3.jpg', true);
      const existing = newAsset(`${root}/admin/2025/09/13/IMG_3.jpg`);
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([external.id]));
      mocks.assetJob.getForStorageTemplateJob
        .mockResolvedValueOnce(getForStorageTemplate(external))
        .mockResolvedValueOnce(getForStorageTemplate(existing));
      mocks.user.getList.mockResolvedValue([{ ...admin, storageLabel: 'admin' }] as any);
      mocks.crypto.hashFile.mockResolvedValue(Buffer.from('checksum'));
      mocks.asset.getByChecksum.mockResolvedValue({ id: existing.id } as any);
      mocks.storage.checkFileExists.mockResolvedValue(false);
      mocks.storage.stat.mockResolvedValue({ atime: new Date(), mtime: new Date() } as any);

      const result = await sut.sort(auth, { assetIds: [external.id], folderPath: target });

      expect(mocks.review.addIgnoredFiles).toHaveBeenCalledWith([external.originalPath]);
      expect(mocks.job.queue).toHaveBeenCalledWith({
        name: JobName.AssetDelete,
        data: { id: external.id, deleteOnDisk: false },
      });
      expect(mocks.asset.update).toHaveBeenCalledWith({ id: existing.id, originalPath: `${root}/${target}/IMG_3.jpg` });
      expect(result.results).toEqual([{ id: external.id, success: true }]);
    });

    it('should move files that are already in the library', async () => {
      const asset = newAsset(`${root}/staging/Camera/IMG_4.jpg`);
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([asset.id]));
      mocks.assetJob.getForStorageTemplateJob.mockResolvedValue(getForStorageTemplate(asset));
      mocks.storage.checkFileExists.mockResolvedValueOnce(false).mockResolvedValue(true);

      await sut.sort(auth, { assetIds: [asset.id], folderPath: target });

      expect(moveFile).toHaveBeenCalledWith(
        expect.objectContaining({
          pathType: AssetPathType.Original,
          oldPath: asset.originalPath,
          newPath: `${root}/${target}/IMG_4.jpg`,
        }),
      );
      expect(mocks.storage.copyFile).not.toHaveBeenCalled();
      expect(mocks.review.addIgnoredFiles).not.toHaveBeenCalled();
    });

    it('should refuse folders outside of the main albums', async () => {
      mocks.user.getList.mockResolvedValue([{ ...admin, storageLabel: 'admin' }] as any);

      await expect(sut.sort(auth, { assetIds: ['asset-1'], folderPath: 'staging/x' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(sut.sort(auth, { assetIds: ['asset-1'], folderPath: 'admin/2025' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('should only allow the admin to sort', async () => {
      const user = UserFactory.create();

      await expect(
        sut.sort(AuthFactory.create(user), { assetIds: ['asset-1'], folderPath: target }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('prepare', () => {
    it('should queue the missing jobs', async () => {
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set(['asset-1', 'asset-2']));
      mocks.review.getAssetsForAnalysis.mockResolvedValue([
        analysisRow({ id: 'asset-1', hasPreview: false }),
        analysisRow({ id: 'asset-2', caption: null, facesRecognizedAt: null }),
      ] as any);

      await expect(sut.prepare(auth, { assetIds: ['asset-1', 'asset-2'] })).resolves.toEqual({ queued: 4 });

      expect(mocks.job.queueAll).toHaveBeenCalledWith([
        { name: JobName.AssetGenerateThumbnails, data: { id: 'asset-1', notify: true } },
        { name: JobName.SmartSearch, data: { id: 'asset-2' } },
        { name: JobName.AssetDetectFaces, data: { id: 'asset-2' } },
        { name: JobName.Caption, data: { id: 'asset-2' } },
      ]);
    });
  });
});
