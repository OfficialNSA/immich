import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Endpoint, HistoryBuilder } from 'src/decorators.js';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { CalendarCreateDto, CalendarResponseDto, CalendarUpdateDto } from 'src/dtos/calendar.dto.js';
import { ApiTag } from 'src/enum.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { CalendarService } from 'src/services/calendar.service.js';
import { UUIDParamDto } from 'src/validation.js';

@ApiTags(ApiTag.Calendars)
@Controller('calendars')
export class CalendarController {
  constructor(private service: CalendarService) {}

  @Get()
  @Authenticated()
  @Endpoint({
    summary: 'Retrieve calendars',
    description: 'Retrieve the calendars of the current user.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  getCalendars(@Auth() auth: AuthDto): Promise<CalendarResponseDto[]> {
    return this.service.getAll(auth);
  }

  @Post()
  @Authenticated()
  @Endpoint({
    summary: 'Create a calendar',
    description: 'Connect an iCal address or import an exported .ics file.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  createCalendar(@Auth() auth: AuthDto, @Body() dto: CalendarCreateDto): Promise<CalendarResponseDto> {
    return this.service.create(auth, dto);
  }

  @Put(':id')
  @Authenticated()
  @Endpoint({
    summary: 'Update a calendar',
    description: 'Rename a calendar, change its address or replace its events with a new .ics file.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  updateCalendar(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Body() dto: CalendarUpdateDto,
  ): Promise<CalendarResponseDto> {
    return this.service.update(auth, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Authenticated()
  @Endpoint({
    summary: 'Delete a calendar',
    description: 'Delete a calendar and its events.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  deleteCalendar(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<void> {
    return this.service.delete(auth, id);
  }

  @Post(':id/sync')
  @HttpCode(HttpStatus.OK)
  @Authenticated()
  @Endpoint({
    summary: 'Refresh a calendar',
    description: 'Download the events of a calendar from its iCal address again.',
    history: new HistoryBuilder().added('v4.0.0'),
  })
  syncCalendar(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<CalendarResponseDto> {
    return this.service.sync(auth, id);
  }
}
