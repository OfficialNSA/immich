import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Endpoint, HistoryBuilder } from 'src/decorators.js';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import {
  ReviewAnalysisResponseDto,
  ReviewAnalyzeDto,
  ReviewCaptionResponseDto,
  ReviewPrepareResponseDto,
  ReviewSortDto,
  ReviewSortResponseDto,
} from 'src/dtos/review.dto.js';
import { ApiTag } from 'src/enum.js';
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
