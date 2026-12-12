import { ReviewReasonType } from 'src/dtos/review.dto.js';
import { buildEventFolder, describeMainFolder } from 'src/utils/main-folder.js';
import type { ReviewScene } from 'src/utils/review-scenes.js';

const SCENE_TEMPERATURE = 100;

const MIN_SCENE_SCORE = 0.08;

const MAX_SCENES = 3;

const MAX_SUGGESTIONS = 6;

const MAX_CALENDAR_SUGGESTIONS = 3;

const TIMED_EVENT_MARGIN_MS = 60 * 60 * 1000;

const MIN_PERSON_SHARE = 0.2;

type Reason = { type: ReviewReasonType; label: string };

export type Signal = { label: string; count: number };

export type RankedScene = { label: string; score: number; withPeople: boolean };

export type CalendarEventRow = {
  title: string;
  location: string | null;
  startAt: Date;
  endAt: Date;
  isAllDay: boolean;
  calendarName: string;
};

export type CalendarMatch = Omit<CalendarEventRow, 'startAt' | 'endAt'> & { startAt: Date; endAt: Date; count: number };

export type ReviewSuggestion = { albumName: string; folderPath: string; albumId: string | null; reasons: Reason[] };

export const getLocalDate = (localDateTime: Date) => localDateTime.toISOString().slice(0, 10);

export const countSignals = (values: string[][], limit: number): Signal[] => {
  const counts = new Map<string, number>();
  for (const assetValues of values) {
    for (const value of new Set(assetValues)) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }

  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .toSorted((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
};

const isDuringEvent = (event: CalendarEventRow, asset: { fileCreatedAt: Date; localDateTime: Date }) => {
  if (event.isAllDay) {
    const date = getLocalDate(asset.localDateTime);
    const start = getLocalDate(event.startAt);
    const end = getLocalDate(event.endAt);
    return date >= start && (date < end || (start === end && date === start));
  }

  const time = asset.fileCreatedAt.getTime();
  return (
    time >= event.startAt.getTime() - TIMED_EVENT_MARGIN_MS && time <= event.endAt.getTime() + TIMED_EVENT_MARGIN_MS
  );
};

export const matchCalendarEvents = (
  events: CalendarEventRow[],
  assets: { fileCreatedAt: Date; localDateTime: Date }[],
): CalendarMatch[] => {
  const seen = new Set<string>();
  return events
    .map((event) => ({ ...event, count: assets.filter((asset) => isDuringEvent(event, asset)).length }))
    .filter(({ count }) => count > 0)
    .toSorted(
      (a, b) =>
        b.count - a.count ||
        a.endAt.getTime() - a.startAt.getTime() - (b.endAt.getTime() - b.startAt.getTime()) ||
        a.title.localeCompare(b.title),
    )
    .filter(({ title, startAt }) => {
      const key = `${title}|${startAt.toISOString()}`;
      if (seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    });
};

const normalize = (vector: number[]) => {
  const length = Math.hypot(...vector) || 1;
  return vector.map((value) => value / length);
};

const dot = (a: number[], b: number[]) => {
  let sum = 0;
  for (let index = 0; index < a.length; index++) {
    sum += a[index] * b[index];
  }

  return sum;
};

export const rankScenes = (
  imageEmbeddings: number[][],
  sceneEmbeddings: number[][],
  scenes: ReviewScene[],
): RankedScene[] => {
  const labels = sceneEmbeddings.map((embedding) => normalize(embedding));
  const totals = Array.from({ length: scenes.length }, () => 0);

  for (const embedding of imageEmbeddings) {
    const image = normalize(embedding);
    const logits = labels.map((label) => dot(image, label) * SCENE_TEMPERATURE);
    const max = Math.max(...logits);
    const exps = logits.map((logit) => Math.exp(logit - max));
    const sum = exps.reduce((total, value) => total + value, 0);
    for (const [index, value] of exps.entries()) {
      totals[index] += value / sum;
    }
  }

  return scenes
    .map((scene, index) => ({
      label: scene.label,
      score: totals[index] / imageEmbeddings.length,
      withPeople: !!scene.withPeople,
    }))
    .filter(({ score }) => score >= MIN_SCENE_SCORE)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, MAX_SCENES);
};

const joinNames = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} & ${names.at(-1)}`;

export const toSuggestionName = (name: string) =>
  name
    .replaceAll(/\b\d{1,2}:\d{2}\b/g, ' ')
    .replaceAll('&', ' und ')
    .replaceAll(/[^\p{L}\p{N}\s.,'-]+/gu, ' ')
    .replaceAll(/\s*-+\s*(?=-|$)/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .replaceAll(/\s+([.,])/g, '$1')
    .replaceAll(/^[\s.,'-]+|[\s,'-]+$/g, '');

type SuggestionInput = {
  date: string;
  endDate: string;
  total: number;
  mainAlbums: { id: string; albumName: string; folderPath: string }[];
  calendarEvents: CalendarMatch[];
  people: Signal[];
  places: Signal[];
  scenes: RankedScene[];
};

export const buildReviewSuggestions = ({
  date,
  endDate,
  total,
  mainAlbums,
  calendarEvents,
  people,
  places,
  scenes,
}: SuggestionInput): ReviewSuggestion[] => {
  const suggestions: ReviewSuggestion[] = [];
  const seen = new Set<string>();
  const albumsByPath = new Map(mainAlbums.map((album) => [album.folderPath, album]));

  const add = (folderPath: string | undefined, albumName: string | undefined, reasons: Reason[]) => {
    if (!folderPath || !albumName || seen.has(folderPath)) {
      return;
    }

    seen.add(folderPath);
    suggestions.push({ albumName, folderPath, albumId: albumsByPath.get(folderPath)?.id ?? null, reasons });
  };

  const addEvent = (name: string, reasons: Reason[]) => {
    const folder = buildEventFolder(date, toSuggestionName(name));
    add(folder?.folderPath, folder?.albumName, reasons);
  };

  for (const album of mainAlbums) {
    const event = describeMainFolder(album.folderPath).event;
    if (event && event.date >= date && event.date <= endDate) {
      add(album.folderPath, album.albumName, [{ type: ReviewReasonType.Existing, label: album.albumName }]);
    }
  }

  for (const event of calendarEvents.slice(0, MAX_CALENDAR_SUGGESTIONS)) {
    addEvent(event.title, [{ type: ReviewReasonType.Calendar, label: event.title }]);
  }

  const namedPeople = people.filter(({ count }) => count / total >= MIN_PERSON_SHARE).map(({ label }) => label);
  const [scene] = scenes;
  const [place] = places;
  const sceneReason = scene && { type: ReviewReasonType.Scene, label: scene.label };
  const placeReason = place && { type: ReviewReasonType.Place, label: place.label };
  const peopleReason = namedPeople.length > 0 && { type: ReviewReasonType.People, label: joinNames(namedPeople) };

  if (scene?.withPeople && peopleReason) {
    addEvent(`${scene.label} ${namedPeople[0]}`, [sceneReason, { ...peopleReason, label: namedPeople[0] }]);
  }

  if (sceneReason && placeReason) {
    addEvent(`${scene.label} ${place.label}`, [sceneReason, placeReason]);
  }

  if (placeReason && date !== endDate) {
    addEvent(`Urlaub ${place.label}`, [placeReason]);
  }

  if (peopleReason && namedPeople.length <= 3) {
    addEvent(peopleReason.label, [peopleReason]);
  }

  if (placeReason) {
    addEvent(place.label, [placeReason]);
  }

  for (const otherScene of scenes) {
    addEvent(otherScene.label, [{ type: ReviewReasonType.Scene, label: otherScene.label }]);
  }

  addEvent('', [{ type: ReviewReasonType.Date, label: date }]);

  return suggestions.slice(0, MAX_SUGGESTIONS);
};
