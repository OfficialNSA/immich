import { ReviewReasonType } from 'src/dtos/review.dto.js';
import { parseEventFolder } from 'src/utils/main-folder.js';
import {
  CalendarEventRow,
  isDuringEvent,
  matchesNameToken,
  toNameTokens,
  toSuggestionName,
} from 'src/utils/review-suggestions.js';

export const DAY_START_HOURS = 4;

const HOUR_MS = 60 * 60 * 1000;

const MINUTES_PER_DAY = 24 * 60;

const SCHEDULE_MARGIN_MINUTES = 60;

const SCHEDULE_STEP_MINUTES = 15;

const TIMED_EVENT_MARGIN_MS = HOUR_MS;

const MIN_RECURRING_EVENTS = 2;

const MIN_SERIES_MEETINGS = 2;

const MIN_WEEKDAY_SHARE = 0.6;

type Reason = { type: ReviewReasonType; label: string };

export type Schedule = { weekday: number; fromMinute: number; toMinute: number };

export type MeetingClock = { date: string; weekday: number; minute: number };

export type MeetingItem = { id: string; localDateTime: Date; events: CalendarEventRow[]; bySchedule: boolean };

export type Meeting = {
  date: string;
  name: string;
  assetIds: string[];
  reasons: Reason[];
  isCalendarMatch: boolean;
};

export const toMeetingClock = (localDateTime: Date): MeetingClock => {
  const shifted = new Date(localDateTime.getTime() - DAY_START_HOURS * HOUR_MS);
  return {
    date: shifted.toISOString().slice(0, 10),
    weekday: shifted.getUTCDay() || 7,
    minute: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
};

export const getWeekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

const getDominant = (values: number[], minCount: number) => {
  const counts = new Map<number, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  const [top] = [...counts].toSorted((a, b) => b[1] - a[1] || a[0] - b[0]);
  if (!top || top[1] < minCount || top[1] / values.length < MIN_WEEKDAY_SHARE) {
    return null;
  }

  return top[0];
};

export const getSchedule = (assets: { localDateTime: Date }[]): Schedule | null => {
  const clocks = assets.map(({ localDateTime }) => toMeetingClock(localDateTime));
  const weekday = getDominant(
    clocks.map((clock) => clock.weekday),
    1,
  );
  if (weekday === null) {
    return null;
  }

  const minutes = clocks.filter((clock) => clock.weekday === weekday).map(({ minute }) => minute);
  return {
    weekday,
    fromMinute: Math.max(
      Math.floor((Math.min(...minutes) - SCHEDULE_MARGIN_MINUTES) / SCHEDULE_STEP_MINUTES) * SCHEDULE_STEP_MINUTES,
      0,
    ),
    toMinute: Math.min(
      Math.ceil((Math.max(...minutes) + SCHEDULE_MARGIN_MINUTES) / SCHEDULE_STEP_MINUTES) * SCHEDULE_STEP_MINUTES,
      MINUTES_PER_DAY - 1,
    ),
  };
};

export const toClockTime = (shiftedMinute: number) => {
  const minute = (shiftedMinute + DAY_START_HOURS * 60) % MINUTES_PER_DAY;
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
};

export const formatSchedule = (weekday: number, schedule?: Schedule) =>
  schedule ? `${weekday} ${toClockTime(schedule.fromMinute)}–${toClockTime(schedule.toMinute)}` : String(weekday);

const normalizeTitle = (title: string) => title.trim().replaceAll(/\s+/g, ' ').toLocaleLowerCase('de');

export const getRecurringTitles = (
  events: { title: string; isAllDay: boolean }[],
  titleCounts: { title: string; count: number | string }[],
  minCount = MIN_RECURRING_EVENTS,
) => {
  const counts = new Map(titleCounts.map(({ title, count }) => [title, Number(count)]));
  return new Set(
    events
      .filter(({ title, isAllDay }) => !isAllDay && (counts.get(title) ?? 0) >= minCount)
      .map(({ title }) => normalizeTitle(title)),
  );
};

const sharesSeriesToken = (seriesTokens: Set<string>, value: string) =>
  [...toNameTokens(value)].some((token) =>
    [...seriesTokens].some((seriesToken) => matchesNameToken(seriesToken, token)),
  );

export const isSeriesTitle = (seriesTokens: Set<string>, knownTitles: Set<string>, title: string) =>
  knownTitles.has(normalizeTitle(title)) || sharesSeriesToken(seriesTokens, title);

export const toMeetingName = (seriesTokens: Set<string>, knownTitles: Set<string>, title: string) => {
  if (knownTitles.has(normalizeTitle(title))) {
    return '';
  }

  const words = title
    .replaceAll(/\[[^\]]*\]/g, ' ')
    .split(/\s+/)
    .filter((word) => !sharesSeriesToken(seriesTokens, word));
  return toSuggestionName(words.join(' '));
};

export const toEventRange = (event: CalendarEventRow) => {
  if (!event.isAllDay) {
    return {
      startAt: new Date(event.startAt.getTime() - TIMED_EVENT_MARGIN_MS),
      endAt: new Date(event.endAt.getTime() + TIMED_EVENT_MARGIN_MS),
      isLocal: false,
    };
  }

  const startAt = new Date(`${event.startAt.toISOString().slice(0, 10)}T00:00:00Z`);
  const endAt = new Date(`${event.endAt.toISOString().slice(0, 10)}T00:00:00Z`);
  return {
    startAt,
    endAt: endAt > startAt ? endAt : new Date(startAt.getTime() + 24 * HOUR_MS),
    isLocal: true,
  };
};

export const getEventsDuring = (events: CalendarEventRow[], asset: { fileCreatedAt: Date; localDateTime: Date }) =>
  events.filter((event) => isDuringEvent(event, asset));

type MeetingInput = {
  items: MeetingItem[];
  seriesTokens: Set<string>;
  knownTitles: Set<string>;
  schedule: Schedule | null;
  existingNames: Map<string, string>;
};

export const buildMeetings = ({
  items,
  seriesTokens,
  knownTitles,
  schedule,
  existingNames,
}: MeetingInput): Meeting[] => {
  const groups = new Map<string, MeetingItem[]>();
  for (const item of items.toSorted((a, b) => a.localDateTime.getTime() - b.localDateTime.getTime())) {
    const { date } = toMeetingClock(item.localDateTime);
    groups.set(date, [...(groups.get(date) ?? []), item]);
  }

  return [...groups]
    .map(([date, groupItems]) => {
      const titles = [...new Set(groupItems.flatMap(({ events }) => events.map(({ title }) => title)))];
      const reasons: Reason[] = titles.map((title) => ({ type: ReviewReasonType.Calendar, label: title }));
      if (schedule && groupItems.some(({ bySchedule }) => bySchedule)) {
        reasons.push({ type: ReviewReasonType.Schedule, label: formatSchedule(schedule.weekday, schedule) });
      }

      const calendarName = titles.map((title) => toMeetingName(seriesTokens, knownTitles, title)).find(Boolean);
      return {
        date,
        name: existingNames.get(date) ?? calendarName ?? '',
        assetIds: groupItems.map(({ id }) => id),
        reasons,
        isCalendarMatch: titles.length > 0,
      };
    })
    .toSorted((a, b) => b.date.localeCompare(a.date));
};

export const getSeriesMeetings = (mainAlbums: { folderPath: string }[], seriesName: string) => {
  const key = seriesName.toLocaleLowerCase('de');
  const meetings = new Map<string, { folderPath: string; name: string }>();
  for (const { folderPath } of mainAlbums) {
    const event = parseEventFolder(folderPath);
    if (event?.series?.toLocaleLowerCase('de') === key && !meetings.has(event.date)) {
      meetings.set(event.date, { folderPath, name: event.name });
    }
  }

  return meetings;
};

export const getSeriesWeekdays = (mainAlbums: { folderPath: string }[]) => {
  const dates = new Map<string, { series: string; weekdays: number[] }>();
  for (const { folderPath } of mainAlbums) {
    const event = parseEventFolder(folderPath);
    if (!event?.series) {
      continue;
    }

    const key = event.series.toLocaleLowerCase('de');
    const entry = dates.get(key) ?? { series: event.series, weekdays: [] };
    entry.weekdays.push(getWeekday(event.date));
    dates.set(key, entry);
  }

  return new Map(
    [...dates].map(([key, { series, weekdays }]) => [
      key,
      { series, weekday: getDominant(weekdays, MIN_SERIES_MEETINGS) },
    ]),
  );
};

export const getAlbumSeries = (folderPath: string, seriesNames: Set<string>) => {
  const event = parseEventFolder(folderPath);
  if (event?.series) {
    return { series: event.series, date: event.date };
  }

  const segments = folderPath.split('/');
  if (segments.length === 2 && /^\d{4}$/.test(segments[0]) && seriesNames.has(segments[1].toLocaleLowerCase('de'))) {
    return { series: segments[1], date: null };
  }

  return null;
};
