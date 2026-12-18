import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Endpoint, HistoryBuilder } from 'src/decorators.js';
import { AssetResponseDto } from 'src/dtos/asset-response.dto.js';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { FolderExclusionDto } from 'src/dtos/view.dto.js';
import { ApiTag, Permission } from 'src/enum.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { ViewService } from 'src/services/view.service.js';

@ApiTags(ApiTag.Views)
@Controller('view')
export class ViewController {
  constructor(private service: ViewService) {}

  @Get('folder/unique-paths')
  @Authenticated({ permission: Permission.FolderRead })
  @Endpoint({
    summary: 'Retrieve unique paths',
    description: 'Retrieve a list of unique folder paths from asset original paths.',
    history: new HistoryBuilder().added('v1').beta('v1').stable('v2'),
  })
  getUniqueOriginalPaths(@Auth() auth: AuthDto): Promise<string[]> {
    return this.service.getUniqueOriginalPaths(auth);
  }

  @Get('folder')
  @Authenticated({ permission: Permission.FolderRead })
  @Endpoint({
    summary: 'Retrieve assets by original path',
    description: 'Retrieve assets that are children of a specific folder.',
    history: new HistoryBuilder().added('v1').beta('v1').stable('v2'),
  })
  getAssetsByOriginalPath(@Auth() auth: AuthDto, @Query('path') path: string): Promise<AssetResponseDto[]> {
    return this.service.getAssetsByOriginalPath(auth, path);
  }

  @Get('folder/exclusions')
  @Authenticated({ permission: Permission.FolderRead })
  @Endpoint({
    summary: 'Retrieve excluded folders',
    description: 'Retrieve the folders whose content is hidden everywhere in Immich.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  getExcludedFolders(@Auth() auth: AuthDto): Promise<string[]> {
    return this.service.getExcludedFolders(auth);
  }

  @Put('folder/exclusions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Authenticated({ permission: Permission.AssetUpdate })
  @Endpoint({
    summary: 'Exclude a folder',
    description:
      'Hide the content of a folder and its subfolders everywhere in Immich, including review. Files added to the folder later are hidden as well.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  excludeFolder(@Auth() auth: AuthDto, @Body() dto: FolderExclusionDto): Promise<void> {
    return this.service.excludeFolder(auth, dto);
  }

  @Delete('folder/exclusions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Authenticated({ permission: Permission.AssetUpdate })
  @Endpoint({
    summary: 'Include an excluded folder',
    description: 'Show the content of a previously excluded folder in Immich again.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  includeFolder(@Auth() auth: AuthDto, @Body() dto: FolderExclusionDto): Promise<void> {
    return this.service.includeFolder(auth, dto);
  }
}
