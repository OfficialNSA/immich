import { BadRequestException, Injectable } from '@nestjs/common';
import { trim } from 'lodash-es';
import { ASSET_VISIBILITY_DEPENDENT_PATHS } from 'src/constants.js';
import { AssetResponseDto, mapAsset } from 'src/dtos/asset-response.dto.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { FolderExclusionDto } from 'src/dtos/view.dto.js';
import { AssetVisibility, JobName } from 'src/enum.js';
import { Resource } from 'src/resource-paths.js';
import { BaseService } from 'src/services/base.service.js';

@Injectable()
export class ViewService extends BaseService {
  getUniqueOriginalPaths(auth: AuthDto): Promise<string[]> {
    return this.viewRepository.getUniqueOriginalPaths(auth.user.id);
  }

  async getAssetsByOriginalPath(auth: AuthDto, path: string): Promise<AssetResponseDto[]> {
    const assets = await this.viewRepository.getAssetsByOriginalPath(auth.user.id, path);
    return assets.map((asset) => mapAsset(asset, { auth }));
  }

  getExcludedFolders(auth: AuthDto): Promise<string[]> {
    return this.viewRepository.getExcludedFolders(auth.user.id);
  }

  async excludeFolder(auth: AuthDto, dto: FolderExclusionDto): Promise<void> {
    await this.viewRepository.createExcludedFolder(auth.user.id, toExclusionPath(dto.path));
    const hiddenIds = await this.viewRepository.hideExcludedAssets(auth.user.id);
    if (hiddenIds.length > 0) {
      await this.albumRepository.updateThumbnails();
    }

    this.sendExclusionChange(auth);
  }

  async includeFolder(auth: AuthDto, dto: FolderExclusionDto): Promise<void> {
    await this.viewRepository.deleteExcludedFolder(auth.user.id, toExclusionPath(dto.path));
    const restored = await this.viewRepository.restoreIncludedAssets(auth.user.id);
    if (restored.length > 0) {
      await this.albumRepository.updateThumbnails();
    }

    await this.jobRepository.queueAll(
      restored
        .filter(({ visibility, hasPreview }) => visibility !== AssetVisibility.Hidden && !hasPreview)
        .map(({ id }) => ({ name: JobName.AssetGenerateThumbnails, data: { id, source: 'upload' } })),
    );

    this.sendExclusionChange(auth);
  }

  private sendExclusionChange(auth: AuthDto) {
    this.resourceRepository.send({
      userIds: [auth.user.id],
      changed: [Resource.assets(), Resource.assetStatistics(), Resource.review(), ...ASSET_VISIBILITY_DEPENDENT_PATHS],
    });
  }
}

const toExclusionPath = (path: string) => {
  const folder = trim(path, '/');
  if (!folder) {
    throw new BadRequestException('Cannot exclude the root folder');
  }

  return `/${folder}`;
};
