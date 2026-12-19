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
  Similar = 'similar',
  Schedule = 'schedule',
  Time = 'time',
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

const ReviewAlbumMatchSchema = z
  .object({
    id: z.uuidv4().describe('Album ID'),
    albumName: z.string().describe('Album name'),
    folderPath: z.string().describe('Folder relative to the library'),
    assetCount: z.int().describe('Number of assets in the album'),
    startDate: z.string().nullable().describe('Date of the earliest asset (YYYY-MM-DD)'),
    endDate: z.string().nullable().describe('Date of the latest asset (YYYY-MM-DD)'),
    score: z.number().describe('How well the selection fits the album, from 0 to 1').meta({ format: 'double' }),
    reasons: z.array(ReviewReasonSchema).describe('Signals the score is based on'),
    targetFolderPath: z
      .string()
      .nullable()
      .describe('Folder to sort into instead of the album folder, e.g. a new meeting of a recurring event'),
  })
  .meta({ id: 'ReviewAlbumMatchDto' });

const ReviewRecurringSchema = z
  .object({
    title: z.string().describe('Calendar event title'),
    count: z.int().describe('Number of calendar events with this title'),
  })
  .meta({ id: 'ReviewRecurringDto' });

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
      albums: z.array(ReviewAlbumMatchSchema).describe('Existing main albums, best match first'),
      calendarEvents: z.array(ReviewCalendarMatchSchema).describe('Calendar events during the selection'),
      people: z.array(ReviewSignalSchema).describe('Named people in the selection'),
      places: z.array(ReviewSignalSchema).describe('Places in the selection'),
      scenes: z.array(ReviewSignalSchema).describe('Detected scenes, count is a confidence in percent'),
      captions: z.array(z.string()).describe('Image descriptions of the selection'),
      recurring: ReviewRecurringSchema.nullable().describe('Recurring calendar event during the selection'),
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

export class ReviewSourceResponseDto extends createZodDto(
  z
    .object({
      path: z.string().describe('Absolute folder path of the source'),
      name: z.string().describe('Folder name'),
      libraryName: z.string().nullable().describe('External library the folder belongs to'),
      count: z.int().describe('Number of assets awaiting review in this folder'),
    })
    .meta({ id: 'ReviewSourceResponseDto' }),
) {}

export class ReviewFolderDto extends createZodDto(
  z.object({ path: z.string().min(1).describe('Absolute folder path') }).meta({ id: 'ReviewFolderDto' }),
) {}

const ReviewSeriesNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .describe('Name of the recurring event, e.g. Jugendtreffen');

export class ReviewRelatedSearchDto extends createZodDto(
  z
    .object({
      assetIds: ReviewAssetIdsSchema,
      folderPath: z.string().min(1).optional().describe('Target folder, its event date is searched as well'),
    })
    .meta({ id: 'ReviewRelatedSearchDto' }),
) {}

const ReviewRelatedAssetSchema = z
  .object({
    id: z.uuidv4().describe('Asset ID'),
    localDateTime: z.string().describe('Local date and time the asset was taken'),
    reasons: z.array(ReviewReasonSchema).describe('Why the asset may belong to the selection'),
    isSuggested: z.boolean().describe('Whether the signals are strong enough to preselect the asset'),
  })
  .meta({ id: 'ReviewRelatedAssetDto' });

export class ReviewRelatedResponseDto extends createZodDto(
  z
    .object({
      eventTitles: z.array(z.string()).describe('Calendar events of the selection that were searched'),
      dates: z.array(z.string()).describe('Days that were searched (YYYY-MM-DD)'),
      candidates: z.array(ReviewRelatedAssetSchema).describe('Unsorted assets that may belong to the selection'),
    })
    .meta({ id: 'ReviewRelatedResponseDto' }),
) {}

export class ReviewSeriesSearchDto extends createZodDto(
  z
    .object({ seriesName: ReviewSeriesNameSchema, assetIds: ReviewAssetIdsSchema })
    .meta({ id: 'ReviewSeriesSearchDto' }),
) {}

const ReviewMeetingSchema = z
  .object({
    date: z.iso.date().describe('Date of the meeting'),
    name: z.string().describe('Suggested name of the meeting, may be empty'),
    assetIds: z.array(z.uuidv4()).describe('Assets taken during the meeting'),
    reasons: z.array(ReviewReasonSchema).describe('Why the assets belong to the meeting'),
    isCalendarMatch: z.boolean().describe('Whether a calendar event of the series covers the meeting'),
  })
  .meta({ id: 'ReviewMeetingDto' });

const ReviewScheduleSchema = z
  .object({
    weekday: z.int().min(1).max(7).describe('ISO weekday, 1 is Monday'),
    from: z.string().describe('Start time (HH:mm)'),
    to: z.string().describe('End time (HH:mm)'),
  })
  .meta({ id: 'ReviewScheduleDto' });

export class ReviewSeriesResponseDto extends createZodDto(
  z
    .object({
      seriesName: z.string().describe('Cleaned name of the recurring event'),
      selection: z.array(ReviewMeetingSchema).describe('Meetings of the selected assets'),
      candidates: z.array(ReviewMeetingSchema).describe('Other meetings found among unsorted assets, newest first'),
      calendarTitles: z.array(z.string()).describe('Calendar event titles that belong to the series'),
      schedule: ReviewScheduleSchema.nullable().describe('Weekday and time of the selected assets'),
    })
    .meta({ id: 'ReviewSeriesResponseDto' }),
) {}

export class ReviewSeriesSortDto extends createZodDto(
  z
    .object({
      seriesName: ReviewSeriesNameSchema,
      meetings: z
        .array(
          z
            .object({
              date: z.iso.date().describe('Date of the meeting'),
              name: z.string().max(200).describe('Name of the meeting, may be empty'),
              assetIds: ReviewAssetIdsSchema,
            })
            .meta({ id: 'ReviewSeriesMeetingDto' }),
        )
        .min(1)
        .max(500)
        .describe('Meetings to create or fill'),
    })
    .meta({ id: 'ReviewSeriesSortDto' }),
) {}

export class ReviewSeriesSortResponseDto extends createZodDto(
  z
    .object({
      folderPaths: z.array(z.string()).describe('Meeting folders relative to the library'),
      results: z.array(BulkIdResponseDto.schema).describe('Result per asset'),
    })
    .meta({ id: 'ReviewSeriesSortResponseDto' }),
) {}
