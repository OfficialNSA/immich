import { ReviewReasonType } from 'src/dtos/review.dto.js';
import { DAY_START_HOURS, toEventRange, toMeetingClock } from 'src/utils/review-series.js';
import { CalendarEventRow, isDuringEvent } from 'src/utils/review-suggestions.js';

const MINUTE_MS = 60 * 1000;

const HOUR_MS = 60 * MINUTE_MS;

const DAY_MS = 24 * HOUR_MS;

const NEAR_TIME_MS = 90 * MINUTE_MS;

const MAX_SPAN_MS = 3 * DAY_MS;

const MAX_SUGGESTED_EVENT_MS = 3 * DAY_MS;

const NEAR_PLACE_METERS = 300;

const MIN_SIMILARITY = 0.8;

const SUGGESTED_SIMILARITY = 0.9;

const EARTH_RADIUS_METERS = 6_371_000;

type Reason = { type: ReviewReasonType; label: string };

type Point = { latitude: number; longitude: number };

export type RelatedRange = { startAt: Date; endAt: Date; isLocal: boolean; event: CalendarEventRow | null };

export type RelatedSelection = {
  fileCreatedAt: Date;
  localDateTime: Date;
  latitude: number | null;
  longitude: number | null;
  people: { id: string; name: string }[];
};

export type RelatedRow = {
  id: string;
  fileCreatedAt: Date;
  localDateTime: Date;
  ranges: number[];
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  similarity: number | null;
  people: { id: string; name: string }[];
};

export type RelatedAsset = { id: string; localDateTime: string; reasons: Reason[]; isSuggested: boolean };

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export const getDistance = (a: Point, b: Point) => {
  const latitude = toRadians(b.latitude - a.latitude);
  const longitude = toRadians(b.longitude - a.longitude);
  const haversine =
    Math.sin(latitude / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(longitude / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(haversine));
};

const toPoint = ({ latitude, longitude }: { latitude: number | null; longitude: number | null }): Point | null =>
  latitude === null || longitude === null ? null : { latitude, longitude };

export const toDayRange = (date: string): RelatedRange => {
  const startAt = new Date(new Date(`${date}T00:00:00Z`).getTime() + DAY_START_HOURS * HOUR_MS);
  return { startAt, endAt: new Date(startAt.getTime() + DAY_MS), isLocal: true, event: null };
};

export const getSelectionDates = (selection: RelatedSelection[], eventDate?: string) =>
  [
    ...new Set([...selection.map(({ localDateTime }) => toMeetingClock(localDateTime).date), eventDate ?? []].flat()),
  ].toSorted();

export const getSelectionEvents = (events: CalendarEventRow[], selection: RelatedSelection[]) => {
  const seen = new Set<string>();
  return events.filter((event) => {
    const key = `${event.title}|${event.startAt.toISOString()}|${event.endAt.toISOString()}`;
    if (seen.has(key) || !selection.some((asset) => isDuringEvent(event, asset))) {
      return false;
    }

    seen.add(key);
    return true;
  });
};

export const buildRelatedRanges = (dates: string[], events: CalendarEventRow[]): RelatedRange[] => [
  ...dates.map((date) => toDayRange(date)),
  ...events.map((event) => ({ ...toEventRange(event), event })),
];

const isSuggestedEvent = (event: CalendarEventRow) =>
  !event.isAllDay || event.endAt.getTime() - event.startAt.getTime() <= MAX_SUGGESTED_EVENT_MS;

export const buildRelatedAssets = (
  selection: RelatedSelection[],
  ranges: RelatedRange[],
  rows: RelatedRow[],
): RelatedAsset[] => {
  const times = selection.map(({ fileCreatedAt }) => fileCreatedAt.getTime());
  const first = Math.min(...times);
  const last = Math.max(...times);
  const isShortSpan = last - first <= MAX_SPAN_MS;
  const points = selection.map((asset) => toPoint(asset)).filter((point): point is Point => !!point);
  const people = new Map(selection.flatMap((asset) => asset.people.map(({ id, name }) => [id, name] as const)));

  return rows.map((row) => {
    const reasons: Reason[] = [];
    const events = row.ranges.map((index) => ranges[index]?.event).filter((event) => !!event);
    for (const title of new Set(events.map(({ title }) => title))) {
      reasons.push({ type: ReviewReasonType.Calendar, label: title });
    }

    const time = row.fileCreatedAt.getTime();
    const gap = Math.min(...times.map((selected) => Math.abs(selected - time)));
    const isNearTime = gap <= NEAR_TIME_MS || (isShortSpan && time >= first && time <= last);
    if (isNearTime) {
      reasons.push({ type: ReviewReasonType.Time, label: String(Math.round(gap / MINUTE_MS)) });
    }

    const point = toPoint(row);
    const isNearPlace = !!point && points.some((selected) => getDistance(selected, point) <= NEAR_PLACE_METERS);
    if (isNearPlace) {
      reasons.push({ type: ReviewReasonType.Place, label: row.city ?? '' });
    }

    const sharedPeople = [...new Set(row.people.filter(({ id }) => people.has(id)).map(({ name }) => name))];
    if (sharedPeople.length > 0) {
      reasons.push({ type: ReviewReasonType.People, label: sharedPeople.join(', ') });
    }

    const similarity = row.similarity ?? 0;
    if (similarity >= MIN_SIMILARITY) {
      reasons.push({ type: ReviewReasonType.Similar, label: String(Math.round(similarity * 100)) });
    }

    return {
      id: row.id,
      localDateTime: row.localDateTime.toISOString(),
      reasons,
      isSuggested:
        isNearTime ||
        isNearPlace ||
        similarity >= SUGGESTED_SIMILARITY ||
        events.some((event) => isSuggestedEvent(event)),
    };
  });
};
