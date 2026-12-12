import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';
import { isoDatetimeToDate } from 'src/validation.js';

const CalendarUrlSchema = z
  .url({ protocol: /^(https?|webcal)$/ })
  .max(4096)
  .describe('iCal address, for example the secret address of a Google calendar');

const CalendarIcsSchema = z.string().min(1).max(10_000_000).describe('Contents of an exported .ics file');

export class CalendarCreateDto extends createZodDto(
  z
    .object({
      name: z.string().trim().min(1).max(200).describe('Calendar name'),
      url: CalendarUrlSchema.optional(),
      ics: CalendarIcsSchema.optional(),
    })
    .refine(({ url, ics }) => !!url !== !!ics, { message: 'Provide either a url or an ics file' })
    .meta({ id: 'CalendarCreateDto' }),
) {}

export class CalendarUpdateDto extends createZodDto(
  z
    .object({
      name: z.string().trim().min(1).max(200).optional().describe('Calendar name'),
      url: CalendarUrlSchema.optional(),
      ics: CalendarIcsSchema.optional(),
    })
    .refine(({ url, ics }) => !(url && ics), { message: 'Provide either a url or an ics file' })
    .meta({ id: 'CalendarUpdateDto' }),
) {}

export class CalendarResponseDto extends createZodDto(
  z
    .object({
      id: z.uuidv4().describe('Calendar ID'),
      name: z.string().describe('Calendar name'),
      url: z.string().nullable().describe('iCal address, null for uploaded files'),
      eventCount: z.int().describe('Number of stored events'),
      createdAt: isoDatetimeToDate.describe('Creation date'),
      syncedAt: isoDatetimeToDate.nullable().describe('Last successful import'),
      syncError: z.string().nullable().describe('Error of the last import'),
    })
    .meta({ id: 'CalendarResponseDto' }),
) {}

type CalendarRow = {
  id: string;
  name: string;
  url: string | null;
  eventCount: number | string | null;
  createdAt: Date;
  syncedAt: Date | null;
  syncError: string | null;
};

export const mapCalendar = (calendar: CalendarRow): CalendarResponseDto => ({
  id: calendar.id,
  name: calendar.name,
  url: calendar.url,
  eventCount: Number(calendar.eventCount ?? 0),
  createdAt: calendar.createdAt,
  syncedAt: calendar.syncedAt,
  syncError: calendar.syncError,
});
