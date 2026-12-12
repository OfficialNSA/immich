import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';
import { BulkIdResponseDto } from 'src/dtos/asset-ids.response.dto.js';
import { isoDatetimeToDate } from 'src/validation.js';

export enum ReviewReasonType {
  Existing = 'existing',
  Calendar = 'calendar',
  People = 'people',
  Place = 'place',
  Scene = 'scene',
  Caption = 'caption',
  Date = 'date',
}

const ReviewReasonTypeSchema = z
  .enum(ReviewReasonType)
  .describe('Source of a suggestion')
  .meta({ id: 'ReviewReasonType' });

const ReviewAssetIdsSchema = z.array(z.uuidv4()).min(1).max(5000).describe('Asset IDs');

export class ReviewAnalyzeDto extends createZodDto(
  z.object({ assetIds: ReviewAssetIdsSchema }).meta({ id: 'ReviewAnalyzeDto' }),
) {}

export class ReviewSortDto extends createZodDto(
  z
    .object({
      assetIds: ReviewAssetIdsSchema,
      folderPath: z
        .string()
        .min(1)
        .max(1024)
        .describe('Target folder relative to the library, e.g. 2025/2025-09-13 Hochzeit'),
    })
    .meta({ id: 'ReviewSortDto' }),
) {}

const ReviewReasonSchema = z
  .object({
    type: ReviewReasonTypeSchema,
    label: z.string().describe('Human readable value, e.g. a calendar event title or a person name'),
  })
  .meta({ id: 'ReviewReasonDto' });

const ReviewSuggestionSchema = z
  .object({
    albumName: z.string().describe('Suggested album name'),
    folderPath: z.string().describe('Suggested folder relative to the library'),
    albumId: z.uuidv4().nullable().describe('Existing main album with this folder'),
    reasons: z.array(ReviewReasonSchema).describe('Signals this suggestion is based on'),
  })
  .meta({ id: 'ReviewSuggestionDto' });

const ReviewSignalSchema = z
  .object({
    label: z.string().describe('Value'),
    count: z.int().describe('Number of selected assets with this value'),
  })
  .meta({ id: 'ReviewSignalDto' });

const ReviewCalendarMatchSchema = z
  .object({
    title: z.string().describe('Event title'),
    calendarName: z.string().describe('Calendar name'),
    location: z.string().nullable().describe('Event location'),
    startAt: isoDatetimeToDate.describe('Start of the event'),
    endAt: isoDatetimeToDate.describe('End of the event'),
    isAllDay: z.boolean().describe('Whether the event lasts all day'),
    count: z.int().describe('Number of selected assets taken during the event'),
  })
  .meta({ id: 'ReviewCalendarMatchDto' });

const ReviewStatusSchema = z
  .object({
    total: z.int().describe('Number of analyzed assets'),
    withPreview: z.int().describe('Assets with a generated preview'),
    withSmartSearch: z.int().describe('Assets with a CLIP embedding'),
    withFaces: z.int().describe('Assets whose faces were detected'),
    withCaption: z.int().describe('Assets with an image description'),
    smartSearchEnabled: z.boolean().describe('Whether CLIP is enabled'),
    facesEnabled: z.boolean().describe('Whether facial recognition is enabled'),
    captionEnabled: z.boolean().describe('Whether image descriptions are enabled'),
    calendarCount: z.int().describe('Number of connected calendars'),
    durationMs: z.int().describe('Time spent on the analysis'),
  })
  .meta({ id: 'ReviewStatusDto' });

export class ReviewAnalysisResponseDto extends createZodDto(
  z
    .object({
      date: z.string().describe('Date of the earliest selected asset (YYYY-MM-DD)'),
      endDate: z.string().describe('Date of the latest selected asset (YYYY-MM-DD)'),
      suggestions: z.array(ReviewSuggestionSchema).describe('Album suggestions, best first'),
      calendarEvents: z.array(ReviewCalendarMatchSchema).describe('Calendar events during the selection'),
      people: z.array(ReviewSignalSchema).describe('Named people in the selection'),
      places: z.array(ReviewSignalSchema).describe('Places in the selection'),
      scenes: z.array(ReviewSignalSchema).describe('Detected scenes, count is a confidence in percent'),
      captions: z.array(z.string()).describe('Image descriptions of the selection'),
      status: ReviewStatusSchema,
    })
    .meta({ id: 'ReviewAnalysisResponseDto' }),
) {}

export class ReviewSortResponseDto extends createZodDto(
  z
    .object({
      albumId: z.uuidv4().nullable().describe('Main album of the target folder'),
      folderPath: z.string().describe('Target folder relative to the library'),
      results: z.array(BulkIdResponseDto.schema).describe('Result per asset'),
    })
    .meta({ id: 'ReviewSortResponseDto' }),
) {}

export class ReviewPrepareResponseDto extends createZodDto(
  z.object({ queued: z.int().describe('Number of queued jobs') }).meta({ id: 'ReviewPrepareResponseDto' }),
) {}

export class ReviewCaptionResponseDto extends createZodDto(
  z.object({ caption: z.string().nullable().describe('Image description') }).meta({ id: 'ReviewCaptionResponseDto' }),
) {}
