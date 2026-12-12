import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';
import { HistoryBuilder } from 'src/decorators.js';
import { JobNameSchema, QueueCommandSchema, QueueJobStatusSchema, QueueNameSchema } from 'src/enum.js';
import { isoDatetimeToDate, queryParamArray } from 'src/validation.js';

export const QueueStatisticsSchema = z
  .object({
    active: z.int().describe('Number of active jobs'),
    completed: z.int().describe('Number of completed jobs'),
    failed: z.int().describe('Number of failed jobs'),
    delayed: z.int().describe('Number of delayed jobs'),
    waiting: z.int().describe('Number of waiting jobs'),
    paused: z
      .int()
      .describe('Number of paused jobs')
      .meta(
        new HistoryBuilder()
          .added('v2.0.0')
          .updated('v4.0.0', 'A paused queue will now also shows its job as `waiting`')
          .deprecated('v4.0.0')
          .getExtensions(),
      ),
  })
  .meta({ id: 'QueueStatisticsDto' });

export class QueueNameParamDto extends createZodDto({
  name: QueueNameSchema,
}) {}

export class QueueCommandDto extends createZodDto({
  command: QueueCommandSchema,
  force: z.boolean().optional().describe('Force the command execution (if applicable)'),
}) {}

export class QueueUpdateDto extends createZodDto({
  isPaused: z.boolean().optional().describe('Whether to pause the queue'),
}) {}

export class QueueDeleteDto extends createZodDto({
  failed: z
    .boolean()
    .optional()
    .describe('If true, will also remove failed jobs from the queue.')
    .meta(new HistoryBuilder().added('v2.4.0').alpha('v2.4.0').getExtensions()),
}) {}

export class QueueJobSearchDto extends createZodDto({
  status: queryParamArray(QueueJobStatusSchema).optional().describe('Filter jobs by status'),
  limit: z.coerce.number().int().min(1).max(1000).optional().describe('Maximum number of jobs per status'),
}) {}

export class QueueJobIdParamDto extends createZodDto({
  name: QueueNameSchema,
  id: z.string().describe('Job ID'),
}) {}

export class QueueJobResponseDto extends createZodDto({
  id: z.string().optional().describe('Job ID'),
  name: JobNameSchema,
  data: z.record(z.string(), z.unknown()).describe('Job data payload'),
  timestamp: z.int().describe('Job creation timestamp'),
  status: QueueJobStatusSchema.optional().describe('Job status'),
  processedOn: z.int().optional().describe('Timestamp when the job started processing'),
  finishedOn: z.int().optional().describe('Timestamp when the job finished'),
  failedReason: z.string().optional().describe('Reason the job failed'),
  stacktrace: z.array(z.string()).optional().describe('Stack traces of failed attempts'),
}) {}

export class QueueJobLogsResponseDto extends createZodDto({
  logs: z.array(z.string()).describe('Log lines written while the job was running'),
}) {}

export class QueueJobCancelDto extends createZodDto({
  jobIds: z.array(z.string()).optional().describe('Jobs to cancel, all active jobs when omitted'),
}) {}

export class QueueJobCancelResponseDto extends createZodDto({
  count: z.int().describe('Number of cancelled jobs'),
}) {}

export class QueueHistorySearchDto extends createZodDto({
  from: isoDatetimeToDate.describe('Start of the time range'),
}) {}

export class QueueHistoryResponseDto extends createZodDto({
  createdAt: isoDatetimeToDate.describe('Time of the recorded change'),
  active: z.int().describe('Number of active jobs'),
  waiting: z.int().describe('Number of waiting jobs'),
  delayed: z.int().describe('Number of delayed jobs'),
  failed: z.int().describe('Number of failed jobs'),
  isPaused: z.boolean().describe('Whether the queue was paused'),
}) {}

export class QueueStatisticsDto extends createZodDto(QueueStatisticsSchema) {}

export class QueueResponseDto extends createZodDto({
  name: QueueNameSchema,
  isPaused: z.boolean().describe('Whether the queue is paused'),
  statistics: QueueStatisticsSchema,
}) {}
