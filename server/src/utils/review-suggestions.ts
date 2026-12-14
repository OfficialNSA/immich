import { ReviewReasonType } from 'src/dtos/review.dto.js';
import { buildEventFolder, describeMainFolder } from 'src/utils/main-folder.js';
import type { ReviewScene } from 'src/utils/review-scenes.js';

const SCENE_TEMPERATURE = 100;

const MIN_SCENE_SCORE = 0.08;

const MAX_SCENES = 3;

const MAX_SUGGESTIONS = 8;

const MAX_CALENDAR_SUGGESTIONS = 3;

const TIMED_EVENT_MARGIN_MS = 60 * 60 * 1000;

const MIN_PERSON_SHARE = 0.2;

const DAY_MS = 24 * 60 * 60 * 1000;

const MAX_ALBUM_MATCHES = 3;

const MIN_ALBUM_SCORE = 0.35;

const LONG_ALBUM_DAYS = 31;

const MIN_NAME_TOKEN_LENGTH = 3;

const MIN_PREFIX_TOKEN_LENGTH = 4;

const ALBUM_WEIGHTS = { clip: 0.4, caption: 0.1, date: 0.35, people: 0.25, places: 0.15, name: 0.3, schedule: 0.25 };

const CLIP_RANGE = { min: 0.78, max: 0.95 };

const CAPTION_RANGE = { min: 0.95, max: 0.98 };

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

export type MainAlbumMatchRow = {
  id: string;
  albumName: string;
  folderPath: string;
  assetCount: number | string;
  startDate: Date | null;
  endDate: Date | null;
  clipSimilarity: number | null;
  captionSimilarity: number | null;
  people: string[];
  places: string[];
};

export type ScoredAlbum = {
  id: string;
  albumName: string;
  folderPath: string;
  assetCount: number;
  startDate: string | null;
  endDate: string | null;
  score: number;
  reasons: Reason[];
  targetFolderPath: string | null;
};

export type AlbumSeries = { series: string; weekday: number | null };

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

export const isDuringEvent = (event: CalendarEventRow, asset: { fileCreatedAt: Date; localDateTime: Date }) => {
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

const scale = (value: number | null, { min, max }: { min: number; max: number }) =>
  value === null ? 0 : Math.min(Math.max((value - min) / (max - min), 0), 1);

const toDayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

const getDateScore = (album: { startDate: string | null; endDate: string | null }, date: string, endDate: string) => {
  if (!album.startDate || !album.endDate) {
    return 0;
  }

  const albumStart = toDayNumber(album.startDate);
  const albumEnd = toDayNumber(album.endDate);
  const gap = Math.max(albumStart - toDayNumber(endDate), toDayNumber(date) - albumEnd, 0);
  const proximity = gap === 0 ? 1 : gap <= 1 ? 0.7 : gap <= 3 ? 0.4 : gap <= 7 ? 0.15 : 0;
  return albumEnd - albumStart > LONG_ALBUM_DAYS ? proximity / 3 : proximity;
};

export const toNameTokens = (value: string) =>
  new Set(
    value
      .toLocaleLowerCase('de')
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length >= MIN_NAME_TOKEN_LENGTH && !/^\d+$/.test(token)),
  );

export const matchesNameToken = (a: string, b: string) =>
  a === b || (Math.min(a.length, b.length) >= MIN_PREFIX_TOKEN_LENGTH && (a.startsWith(b) || b.startsWith(a)));

const sharesToken = (a: Set<string>, b: string) =>
  [...toNameTokens(b)].some((token) => [...a].some((value) => matchesNameToken(value, token)));

const toLocalDate = (value: Date | null) => (value ? getLocalDate(value) : null);

const isSortableAlbum = (folderPath: string) => folderPath !== '.' && !/^\d{4}$/.test(folderPath);

const getRarity = (albumValues: string[][]) => {
  const albumCounts = new Map<string, number>();
  for (const values of albumValues) {
    for (const value of values) {
      albumCounts.set(value, (albumCounts.get(value) ?? 0) + 1);
    }
  }

  return (value: string) => 1 - Math.max((albumCounts.get(value) ?? 0) - 1, 0) / albumValues.length;
};

const getSharedScore = (shared: Signal[], total: number, rarity: (value: string) => number) =>
  total === 0 ? 0 : shared.reduce((sum, { label, count }) => sum + count * rarity(label), 0) / total;

type AlbumScoreInput = {
  date: string;
  endDate: string;
  albums: MainAlbumMatchRow[];
  calendarEvents: CalendarMatch[];
  people: Signal[];
  places: Signal[];
  scenes: RankedScene[];
  albumSeries?: Map<string, AlbumSeries>;
  meetingWeekday?: number | null;
};

export const scoreMainAlbums = ({
  date,
  endDate,
  albums,
  calendarEvents,
  people,
  places,
  scenes,
  albumSeries = new Map(),
  meetingWeekday = null,
}: AlbumScoreInput): ScoredAlbum[] => {
  const candidates = albums.filter(({ folderPath }) => isSortableAlbum(folderPath));
  const peopleTotal = people.reduce((total, { count }) => total + count, 0);
  const placesTotal = places.reduce((total, { count }) => total + count, 0);
  const peopleRarity = getRarity(candidates.map((album) => album.people));
  const placeRarity = getRarity(candidates.map((album) => album.places));

  return candidates
    .map((album) => {
      const event = describeMainFolder(album.folderPath).event;
      const range = {
        startDate: toLocalDate(album.startDate) ?? event?.date ?? null,
        endDate: toLocalDate(album.endDate) ?? event?.date ?? null,
      };
      const reasons: Reason[] = [{ type: ReviewReasonType.Existing, label: album.albumName }];

      const dateScore = getDateScore(range, date, endDate);
      if (dateScore > 0 && range.startDate) {
        reasons.push({
          type: ReviewReasonType.Date,
          label: range.startDate === range.endDate ? range.startDate : `${range.startDate} – ${range.endDate}`,
        });
      }

      const albumPeople = new Set(album.people);
      const sharedPeople = people.filter(({ label }) => albumPeople.has(label));
      const peopleScore = getSharedScore(sharedPeople, peopleTotal, peopleRarity);
      if (sharedPeople.length > 0) {
        reasons.push({ type: ReviewReasonType.People, label: joinNames(sharedPeople.map(({ label }) => label)) });
      }

      const albumPlaces = new Set(album.places);
      const sharedPlaces = places.filter(({ label }) => albumPlaces.has(label));
      const placeScore = getSharedScore(sharedPlaces, placesTotal, placeRarity);
      if (sharedPlaces.length > 0) {
        reasons.push({ type: ReviewReasonType.Place, label: sharedPlaces.map(({ label }) => label).join(', ') });
      }

      const series = albumSeries.get(album.id);
      const nameTokens = toNameTokens(
        series ? `${series.series} ${event?.name ?? ''}` : (event?.name ?? album.albumName),
      );
      const calendarMatch = calendarEvents.find(({ title }) => sharesToken(nameTokens, title));
      const sceneMatch = scenes.find(({ label }) => sharesToken(nameTokens, label));
      const nameScore = Math.min((calendarMatch ? 1 : 0) + (sceneMatch ? 0.5 : 0), 1);
      if (calendarMatch) {
        reasons.push({ type: ReviewReasonType.Calendar, label: calendarMatch.title });
      }
      if (sceneMatch) {
        reasons.push({ type: ReviewReasonType.Scene, label: sceneMatch.label });
      }

      const scheduleScore = series?.weekday && series.weekday === meetingWeekday ? 1 : 0;
      if (scheduleScore > 0) {
        reasons.push({ type: ReviewReasonType.Schedule, label: String(meetingWeekday) });
      }

      const clipScore = scale(album.clipSimilarity, CLIP_RANGE);
      const captionScore = scale(album.captionSimilarity, CAPTION_RANGE);
      if (album.clipSimilarity !== null && clipScore > 0) {
        reasons.push({ type: ReviewReasonType.Similar, label: String(Math.round(album.clipSimilarity * 100)) });
      }

      const score =
        ALBUM_WEIGHTS.clip * clipScore +
        ALBUM_WEIGHTS.caption * captionScore +
        ALBUM_WEIGHTS.date * dateScore +
        ALBUM_WEIGHTS.people * peopleScore +
        ALBUM_WEIGHTS.places * placeScore +
        ALBUM_WEIGHTS.name * nameScore +
        ALBUM_WEIGHTS.schedule * scheduleScore;

      return {
        id: album.id,
        albumName: album.albumName,
        folderPath: album.folderPath,
        assetCount: Number(album.assetCount),
        ...range,
        score: Math.round(Math.min(score, 1) * 100) / 100,
        reasons,
        targetFolderPath: null,
      };
    })
    .toSorted((a, b) => b.score - a.score || b.folderPath.localeCompare(a.folderPath));
};

type SuggestionInput = {
  date: string;
  endDate: string;
  total: number;
  mainAlbums: { id: string; albumName: string; folderPath: string }[];
  scoredAlbums: ScoredAlbum[];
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
  scoredAlbums,
  calendarEvents,
  people,
  places,
  scenes,
}: SuggestionInput): ReviewSuggestion[] => {
  const suggestions: ReviewSuggestion[] = [];
  const seen = new Set<string>();
  const albumsByPath = new Map(mainAlbums.map((album) => [album.folderPath, album]));

  const add = (
    folderPath: string | undefined,
    albumName: string | undefined,
    reasons: Reason[],
    albumId = folderPath ? albumsByPath.get(folderPath)?.id : undefined,
  ) => {
    if (!folderPath || !albumName || seen.has(folderPath)) {
      return;
    }

    seen.add(folderPath);
    suggestions.push({ albumName, folderPath, albumId: albumId ?? null, reasons });
  };

  const addEvent = (name: string, reasons: Reason[]) => {
    const folder = buildEventFolder(date, toSuggestionName(name));
    add(folder?.folderPath, folder?.albumName, reasons);
  };

  for (const album of scoredAlbums.filter(({ score }) => score >= MIN_ALBUM_SCORE).slice(0, MAX_ALBUM_MATCHES)) {
    if (album.targetFolderPath) {
      add(album.targetFolderPath, describeMainFolder(album.targetFolderPath).albumName, album.reasons);
      continue;
    }

    add(album.folderPath, album.albumName, album.reasons, album.id);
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
