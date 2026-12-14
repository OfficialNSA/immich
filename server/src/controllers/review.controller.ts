import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Endpoint, HistoryBuilder } from 'src/decorators.js';
import { AssetResponseDto } from 'src/dtos/asset-response.dto.js';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import {
  ReviewAnalysisResponseDto,
  ReviewAnalyzeDto,
  ReviewCaptionResponseDto,
  ReviewFolderDto,
  ReviewPrepareResponseDto,
  ReviewRelatedResponseDto,
  ReviewRelatedSearchDto,
  ReviewSeriesResponseDto,
  ReviewSeriesSearchDto,
  ReviewSeriesSortDto,
  ReviewSeriesSortResponseDto,
  ReviewSortDto,
  ReviewSortResponseDto,
  ReviewSourceResponseDto,
} from 'src/dtos/review.dto.js';
import { ApiTag, Permission } from 'src/enum.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { CaptionService } from 'src/services/caption.service.js';
import { ReviewService } from 'src/services/review.service.js';
import { UUIDParamDto } from 'src/validation.js';

@ApiTags(ApiTag.Review)
@Controller('review')
export class ReviewController {
  constructor(
    private service: ReviewService,
    private captionService: CaptionService,
  ) {}

  @Post('analyze')
  @HttpCode(HttpStatus.OK)
  @Authenticated()
  @Endpoint({
    summary: 'Analyze photos',
    description:
      'Suggest album names and folders for a selection of photos based on dates, calendars, people, places and scenes.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  analyzeAssets(@Auth() auth: AuthDto, @Body() dto: ReviewAnalyzeDto): Promise<ReviewAnalysisResponseDto> {
    return this.service.analyze(auth, dto);
  }

  @Get('sources')
  @Authenticated({ permission: Permission.TimelineRead })
  @Endpoint({
    summary: 'Retrieve review sources',
    description:
      'Retrieve the top level folders that contain photos awaiting review, such as uploads and external libraries.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  getReviewSources(@Auth() auth: AuthDto): Promise<ReviewSourceResponseDto[]> {
    return this.service.getSources(auth);
  }

  @Get('folders')
  @Authenticated({ permission: Permission.FolderRead })
  @Endpoint({
    summary: 'Retrieve review folders',
    description: 'Retrieve the folders that contain photos awaiting review.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  getReviewFolders(@Auth() auth: AuthDto): Promise<string[]> {
    return this.service.getFolders(auth);
  }

  @Get('folder')
  @Authenticated({ permission: Permission.FolderRead })
  @Endpoint({
    summary: 'Retrieve review folder assets',
    description: 'Retrieve the photos awaiting review that are directly inside a folder.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  getReviewFolderAssets(@Auth() auth: AuthDto, @Query() dto: ReviewFolderDto): Promise<AssetResponseDto[]> {
    return this.service.getFolderAssets(auth, dto);
  }

  @Post('prepare')
  @HttpCode(HttpStatus.OK)
  @Authenticated()
  @Endpoint({
    summary: 'Prepare photos for analysis',
    description: 'Queue the missing machine learning jobs of a selection of photos.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  prepareAssetsForReview(@Auth() auth: AuthDto, @Body() dto: ReviewAnalyzeDto): Promise<ReviewPrepareResponseDto> {
    return this.service.prepare(auth, dto);
  }

  @Post('sort')
  @HttpCode(HttpStatus.OK)
  @Authenticated()
  @Endpoint({
    summary: 'Sort photos into a folder',
    description:
      'Copy photos into a library folder, or move them when they already are in the library. The original files of uploads and external libraries stay untouched.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  sortAssets(@Auth() auth: AuthDto, @Body() dto: ReviewSortDto): Promise<ReviewSortResponseDto> {
    return this.service.sort(auth, dto);
  }

  @Post('related')
  @HttpCode(HttpStatus.OK)
  @Authenticated()
  @Endpoint({
    summary: 'Find photos related to a selection',
    description:
      'Find other unsorted photos taken during the same calendar events, close in time, at the same place, with the same people or looking similar.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  searchReviewRelated(@Auth() auth: AuthDto, @Body() dto: ReviewRelatedSearchDto): Promise<ReviewRelatedResponseDto> {
    return this.service.searchRelated(auth, dto);
  }

  @Post('series/search')
  @HttpCode(HttpStatus.OK)
  @Authenticated()
  @Endpoint({
    summary: 'Find meetings of a recurring event',
    description:
      'Group the selected photos into meetings and find other unsorted photos taken during calendar events of the series or on the same weekday and time.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  searchReviewSeries(@Auth() auth: AuthDto, @Body() dto: ReviewSeriesSearchDto): Promise<ReviewSeriesResponseDto> {
    return this.service.searchSeries(auth, dto);
  }

  @Post('series/sort')
  @HttpCode(HttpStatus.OK)
  @Authenticated()
  @Endpoint({
    summary: 'Sort photos into a recurring event',
    description: 'Sort photos into one folder per meeting below the year and the name of the recurring event.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  sortReviewSeries(@Auth() auth: AuthDto, @Body() dto: ReviewSeriesSortDto): Promise<ReviewSeriesSortResponseDto> {
    return this.service.sortSeries(auth, dto);
  }

  @Get('captions/:id')
  @Authenticated()
  @Endpoint({
    summary: 'Retrieve an image description',
    description: 'Retrieve the machine learning description of a photo.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  getAssetCaption(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<ReviewCaptionResponseDto> {
    return this.captionService.getCaption(auth, id);
  }
}
