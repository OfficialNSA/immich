import { BadRequestException } from '@nestjs/common';
import { mapAsset } from 'src/dtos/asset-response.dto.js';
import { AssetVisibility, JobName } from 'src/enum.js';
import { ViewService } from 'src/services/view.service.js';
import { AssetFactory } from 'test/factories/asset.factory.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { getForAsset } from 'test/mappers.js';
import { ServiceMocks, newTestService } from 'test/utils.js';

describe(ViewService.name, () => {
  let sut: ViewService;
  let mocks: ServiceMocks;

  beforeEach(() => {
    ({ sut, mocks } = newTestService(ViewService));
  });

  it('should work', () => {
    expect(sut).toBeDefined();
  });

  describe('getUniqueOriginalPaths', () => {
    it('should return unique original paths', async () => {
      const mockPaths = ['path1', 'path2', 'path3'];
      mocks.view.getUniqueOriginalPaths.mockResolvedValue(mockPaths);

      const result = await sut.getUniqueOriginalPaths(authStub.admin);

      expect(result).toEqual(mockPaths);
      expect(mocks.view.getUniqueOriginalPaths).toHaveBeenCalledWith(authStub.admin.user.id);
    });
  });

  describe('getAssetsByOriginalPath', () => {
    it('should return assets by original path', async () => {
      const path = '/asset';

      const asset1 = AssetFactory.create({ originalPath: '/asset/path1' });
      const asset2 = AssetFactory.create({ originalPath: '/asset/path2' });

      const mockAssets = [asset1, asset2];

      const mockAssetReponseDto = mockAssets.map((asset) => mapAsset(getForAsset(asset), { auth: authStub.admin }));

      mocks.view.getAssetsByOriginalPath.mockResolvedValue(mockAssets as any);

      const result = await sut.getAssetsByOriginalPath(authStub.admin, path);
      expect(result).toEqual(mockAssetReponseDto);
      await expect(mocks.view.getAssetsByOriginalPath(authStub.admin.user.id, path)).resolves.toEqual(mockAssets);
    });
  });

  describe('getExcludedFolders', () => {
    it('should return the excluded folders of the user', async () => {
      mocks.view.getExcludedFolders.mockResolvedValue(['/photos/junk']);

      await expect(sut.getExcludedFolders(authStub.admin)).resolves.toEqual(['/photos/junk']);
      expect(mocks.view.getExcludedFolders).toHaveBeenCalledWith(authStub.admin.user.id);
    });
  });

  describe('excludeFolder', () => {
    it('should store the normalized path and hide its assets', async () => {
      mocks.view.createExcludedFolder.mockResolvedValue();
      mocks.view.hideExcludedAssets.mockResolvedValue(['asset-1']);
      mocks.album.updateThumbnails.mockResolvedValue(1);

      await sut.excludeFolder(authStub.admin, { path: 'photos/junk/' });

      expect(mocks.view.createExcludedFolder).toHaveBeenCalledWith(authStub.admin.user.id, '/photos/junk');
      expect(mocks.view.hideExcludedAssets).toHaveBeenCalledWith(authStub.admin.user.id);
      expect(mocks.album.updateThumbnails).toHaveBeenCalled();
    });

    it('should not update album thumbnails when nothing was hidden', async () => {
      mocks.view.createExcludedFolder.mockResolvedValue();
      mocks.view.hideExcludedAssets.mockResolvedValue([]);

      await sut.excludeFolder(authStub.admin, { path: '/photos/empty' });

      expect(mocks.album.updateThumbnails).not.toHaveBeenCalled();
    });

    it('should not exclude the root folder', async () => {
      await expect(sut.excludeFolder(authStub.admin, { path: '/' })).rejects.toBeInstanceOf(BadRequestException);
      expect(mocks.view.createExcludedFolder).not.toHaveBeenCalled();
    });
  });

  describe('includeFolder', () => {
    it('should restore the assets and generate missing thumbnails', async () => {
      mocks.view.deleteExcludedFolder.mockResolvedValue();
      mocks.view.restoreIncludedAssets.mockResolvedValue([
        { id: 'processed', visibility: AssetVisibility.Timeline, hasPreview: true },
        { id: 'unprocessed', visibility: AssetVisibility.Archive, hasPreview: false },
        { id: 'motion-part', visibility: AssetVisibility.Hidden, hasPreview: false },
      ]);
      mocks.album.updateThumbnails.mockResolvedValue(1);

      await sut.includeFolder(authStub.admin, { path: '/photos/junk' });

      expect(mocks.view.deleteExcludedFolder).toHaveBeenCalledWith(authStub.admin.user.id, '/photos/junk');
      expect(mocks.view.restoreIncludedAssets).toHaveBeenCalledWith(authStub.admin.user.id);
      expect(mocks.album.updateThumbnails).toHaveBeenCalled();
      expect(mocks.job.queueAll).toHaveBeenCalledWith([
        { name: JobName.AssetGenerateThumbnails, data: { id: 'unprocessed', source: 'upload' } },
      ]);
    });
  });
});
