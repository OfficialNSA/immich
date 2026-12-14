import { Injectable } from '@nestjs/common';
import { Insertable, Kysely, Updateable } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DummyValue, GenerateSql } from 'src/decorators.js';
import { DB } from 'src/schema/index.js';
import { CalendarEventTable } from 'src/schema/tables/calendar-event.table.js';
import { CalendarTable } from 'src/schema/tables/calendar.table.js';
import { asUuid } from 'src/utils/database.js';

const EVENT_INSERT_CHUNK_SIZE = 1000;

export type CalendarEventInsert = Omit<Insertable<CalendarEventTable>, 'calendarId'>;

@Injectable()
export class CalendarRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  @GenerateSql({ params: [DummyValue.UUID] })
  getAll(ownerId: string) {
    return this.db
      .selectFrom('calendar')
      .selectAll('calendar')
      .select((eb) =>
        eb
          .selectFrom('calendar_event')
          .select((eb) => eb.fn.countAll<number>().as('count'))
          .whereRef('calendar_event.calendarId', '=', 'calendar.id')
          .as('eventCount'),
      )
      .where('calendar.ownerId', '=', asUuid(ownerId))
      .orderBy('calendar.createdAt', 'asc')
      .execute();
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  get(id: string) {
    return this.db
      .selectFrom('calendar')
      .selectAll('calendar')
      .select((eb) =>
        eb
          .selectFrom('calendar_event')
          .select((eb) => eb.fn.countAll<number>().as('count'))
          .whereRef('calendar_event.calendarId', '=', 'calendar.id')
          .as('eventCount'),
      )
      .where('calendar.id', '=', asUuid(id))
      .executeTakeFirst();
  }

  @GenerateSql()
  getAllWithUrl() {
    return this.db.selectFrom('calendar').select(['id', 'url']).where('url', 'is not', null).execute();
  }

  create(calendar: Insertable<CalendarTable>) {
    return this.db.insertInto('calendar').values(calendar).returning('id').executeTakeFirstOrThrow();
  }

  async update(id: string, calendar: Updateable<CalendarTable>) {
    await this.db.updateTable('calendar').set(calendar).where('id', '=', asUuid(id)).execute();
  }

  async delete(id: string) {
    await this.db.deleteFrom('calendar').where('id', '=', asUuid(id)).execute();
  }

  async replaceEvents(calendarId: string, events: CalendarEventInsert[]) {
    await this.db.transaction().execute(async (tx) => {
      await tx.deleteFrom('calendar_event').where('calendarId', '=', asUuid(calendarId)).execute();
      for (let index = 0; index < events.length; index += EVENT_INSERT_CHUNK_SIZE) {
        await tx
          .insertInto('calendar_event')
          .values(events.slice(index, index + EVENT_INSERT_CHUNK_SIZE).map((event) => ({ ...event, calendarId })))
          .execute();
      }
    });
  }

  @GenerateSql({ params: [DummyValue.UUID, DummyValue.DATE, DummyValue.DATE] })
  getEventsInRange(ownerId: string, from: Date, to: Date) {
    return this.db
      .selectFrom('calendar_event')
      .innerJoin('calendar', 'calendar.id', 'calendar_event.calendarId')
      .select([
        'calendar_event.id',
        'calendar_event.title',
        'calendar_event.location',
        'calendar_event.startAt',
        'calendar_event.endAt',
        'calendar_event.isAllDay',
        'calendar.name as calendarName',
      ])
      .where('calendar.ownerId', '=', asUuid(ownerId))
      .where('calendar_event.startAt', '<=', to)
      .where('calendar_event.endAt', '>=', from)
      .orderBy('calendar_event.startAt', 'asc')
      .limit(200)
      .execute();
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  getEventTitles(ownerId: string) {
    return this.db
      .selectFrom('calendar_event')
      .innerJoin('calendar', 'calendar.id', 'calendar_event.calendarId')
      .select((eb) => ['calendar_event.title', eb.fn.countAll<number>().as('count')])
      .where('calendar.ownerId', '=', asUuid(ownerId))
      .groupBy('calendar_event.title')
      .execute();
  }

  @GenerateSql({ params: [DummyValue.UUID, [DummyValue.STRING]] })
  getEventsByTitles(ownerId: string, titles: string[]) {
    if (titles.length === 0) {
      return Promise.resolve([]);
    }

    return this.db
      .selectFrom('calendar_event')
      .innerJoin('calendar', 'calendar.id', 'calendar_event.calendarId')
      .select([
        'calendar_event.id',
        'calendar_event.title',
        'calendar_event.location',
        'calendar_event.startAt',
        'calendar_event.endAt',
        'calendar_event.isAllDay',
        'calendar.name as calendarName',
      ])
      .where('calendar.ownerId', '=', asUuid(ownerId))
      .where('calendar_event.title', 'in', titles)
      .orderBy('calendar_event.startAt', 'asc')
      .execute();
  }
}
