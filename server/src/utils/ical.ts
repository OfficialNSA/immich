import ICAL from 'ical.js';
import type { CalendarEventInsert } from 'src/repositories/calendar.repository.js';

const MAX_OCCURRENCES_PER_EVENT = 2000;

const WINDOW_START = ICAL.Time.fromJSDate(new Date(Date.UTC(1970, 0, 1)), true);

const getWindowEnd = () => {
  const end = new Date();
  end.setUTCFullYear(end.getUTCFullYear() + 2);
  return ICAL.Time.fromJSDate(end, true);
};

const toDate = (time: ICAL.Time) =>
  time.isDate ? new Date(Date.UTC(time.year, time.month - 1, time.day)) : time.toJSDate();

const toEvent = (event: ICAL.Event, start: ICAL.Time, end: ICAL.Time): CalendarEventInsert => {
  const startAt = toDate(start);
  const endAt = toDate(end);
  return {
    title: (event.summary || '').trim(),
    location: event.location?.trim() || null,
    startAt,
    endAt: endAt < startAt ? startAt : endAt,
    isAllDay: start.isDate,
  };
};

const expandEvent = (event: ICAL.Event, windowEnd: ICAL.Time): CalendarEventInsert[] => {
  if (!event.startDate) {
    return [];
  }

  if (!event.isRecurring()) {
    return [toEvent(event, event.startDate, event.endDate ?? event.startDate)];
  }

  const events: CalendarEventInsert[] = [];
  const iterator = event.iterator();
  for (let next = iterator.next(); next && events.length < MAX_OCCURRENCES_PER_EVENT; next = iterator.next()) {
    if (next.compare(windowEnd) > 0) {
      break;
    }

    if (next.compare(WINDOW_START) < 0) {
      continue;
    }

    const details = event.getOccurrenceDetails(next);
    events.push(toEvent(details.item, details.startDate, details.endDate));
  }

  return events;
};

export const parseIcs = (ics: string): CalendarEventInsert[] => {
  const root = new ICAL.Component(ICAL.parse(ics));
  for (const timezone of root.getAllSubcomponents('vtimezone')) {
    ICAL.TimezoneService.register(timezone);
  }

  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Event[] = [];
  for (const component of root.getAllSubcomponents('vevent')) {
    const event = new ICAL.Event(component);
    if (event.isRecurrenceException()) {
      exceptions.push(event);
    } else {
      masters.set(event.uid ?? String(masters.size), event);
    }
  }

  for (const exception of exceptions) {
    const master = masters.get(exception.uid);
    if (master) {
      master.relateException(exception);
    }
  }

  const windowEnd = getWindowEnd();
  return masters
    .values()
    .flatMap((event) => expandEvent(event, windowEnd))
    .filter((event) => event.title.length > 0)
    .toArray();
};

export const toIcsUrl = (url: string) => url.replace(/^webcal:\/\//i, 'https://');
