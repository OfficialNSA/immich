import { BadRequestException, Injectable } from '@nestjs/common';
import { OnJob } from 'src/decorators.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { CalendarCreateDto, CalendarResponseDto, CalendarUpdateDto, mapCalendar } from 'src/dtos/calendar.dto.js';
import { JobName, JobStatus, QueueName } from 'src/enum.js';
import { BaseService } from 'src/services/base.service.js';
import type { JobOf } from 'src/types.js';
import { parseIcs, toIcsUrl } from 'src/utils/ical.js';

const FETCH_TIMEOUT_MS = 30_000;

@Injectable()
export class CalendarService extends BaseService {
  async getAll(auth: AuthDto): Promise<CalendarResponseDto[]> {
    const calendars = await this.calendarRepository.getAll(auth.user.id);
    return calendars.map((calendar) => mapCalendar(calendar));
  }

  async create(auth: AuthDto, dto: CalendarCreateDto): Promise<CalendarResponseDto> {
    const events = dto.ics ? this.parseOrFail(dto.ics) : undefined;
    const { id } = await this.calendarRepository.create({
      ownerId: auth.user.id,
      name: dto.name,
      url: dto.url ?? null,
    });

    if (events) {
      await this.calendarRepository.replaceEvents(id, events);
      await this.calendarRepository.update(id, { syncedAt: new Date(), syncError: null });
    } else {
      await this.syncUrl(id, dto.url!);
    }

    return this.findOrFail(auth, id);
  }

  async update(auth: AuthDto, id: string, dto: CalendarUpdateDto): Promise<CalendarResponseDto> {
    const calendar = await this.findOrFail(auth, id);
    const events = dto.ics ? this.parseOrFail(dto.ics) : undefined;

    await this.calendarRepository.update(id, {
      name: dto.name ?? calendar.name,
      url: events ? null : (dto.url ?? calendar.url),
    });

    if (events) {
      await this.calendarRepository.replaceEvents(id, events);
      await this.calendarRepository.update(id, { syncedAt: new Date(), syncError: null });
    } else if (dto.url) {
      await this.syncUrl(id, dto.url);
    }

    return this.findOrFail(auth, id);
  }

  async delete(auth: AuthDto, id: string): Promise<void> {
    await this.findOrFail(auth, id);
    await this.calendarRepository.delete(id);
  }

  async sync(auth: AuthDto, id: string): Promise<CalendarResponseDto> {
    const calendar = await this.findOrFail(auth, id);
    if (!calendar.url) {
      throw new BadRequestException('Only calendars with an address can be refreshed, upload the file again instead');
    }

    await this.syncUrl(id, calendar.url);
    return this.findOrFail(auth, id);
  }

  @OnJob({ name: JobName.CalendarSyncQueueAll, queue: QueueName.BackgroundTask })
  async handleQueueSyncAll(): Promise<JobStatus> {
    const calendars = await this.calendarRepository.getAllWithUrl();
    await this.jobRepository.queueAll(calendars.map(({ id }) => ({ name: JobName.CalendarSync, data: { id } })));
    return JobStatus.Success;
  }

  @OnJob({ name: JobName.CalendarSync, queue: QueueName.BackgroundTask })
  async handleSync({ id }: JobOf<JobName.CalendarSync>): Promise<JobStatus> {
    const calendar = await this.calendarRepository.get(id);
    if (!calendar?.url) {
      return JobStatus.Skipped;
    }

    return (await this.syncUrl(id, calendar.url)) ? JobStatus.Success : JobStatus.Failed;
  }

  private async syncUrl(id: string, url: string): Promise<boolean> {
    try {
      const response = await fetch(toIcsUrl(url), { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!response.ok) {
        throw new Error(`The server answered with ${response.status} ${response.statusText}`);
      }

      const events = parseIcs(await response.text());
      await this.calendarRepository.replaceEvents(id, events);
      await this.calendarRepository.update(id, { syncedAt: new Date(), syncError: null });
      this.logger.log(`Imported ${events.length} event(s) into calendar ${id}`);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Unable to import calendar ${id}: ${message}`);
      await this.calendarRepository.update(id, { syncError: message });
      return false;
    }
  }

  private parseOrFail(ics: string) {
    try {
      return parseIcs(ics);
    } catch (error) {
      throw new BadRequestException(`Invalid calendar file: ${error instanceof Error ? error.message : error}`);
    }
  }

  private async findOrFail(auth: AuthDto, id: string) {
    const calendar = await this.calendarRepository.get(id);
    if (!calendar || calendar.ownerId !== auth.user.id) {
      throw new BadRequestException('Calendar not found');
    }

    return mapCalendar(calendar);
  }
}
