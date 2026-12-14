import { BadRequestException, Injectable } from '@nestjs/common';
import path from 'node:path';
import { ASSET_VISIBILITY_DEPENDENT_PATHS } from 'src/constants.js';
import { StorageCore } from 'src/cores/storage.core.js';
import { BulkIdErrorReason, BulkIdResponseDto } from 'src/dtos/asset-ids.response.dto.js';
import { AssetResponseDto, mapAsset } from 'src/dtos/asset-response.dto.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import {
  ReviewAnalysisResponseDto,
  ReviewAnalyzeDto,
  ReviewFolderDto,
  ReviewPrepareResponseDto,
  ReviewRelatedResponseDto,
  ReviewRelatedSearchDto,
  ReviewSeriesResponseDto,
  ReviewSeriesSearchDto,
  ReviewSeriesSortDto,
  ReviewSeriesSortResponseDto,
  ReviewSortDto,
  ReviewSortResponseDto,
  ReviewSourceResponseDto,
} from 'src/dtos/review.dto.js';
import { JobName, Permission } from 'src/enum.js';
import { Resource } from 'src/resource-paths.js';
import { BaseService } from 'src/services/base.service.js';
import type { JobItem } from 'src/types.js';
import { renderCaption } from 'src/utils/caption.js';
import { MainAlbumReconciler, getStorageLabels } from 'src/utils/main-album-reconciler.js';
import { MainFolderFiles } from 'src/utils/main-folder-files.js';
import {
  buildEventFolder,
  getFolderSyncRoot,
  parseEventFolder,
  toSeriesName,
  toSortFolder,
} from 'src/utils/main-folder.js';
import { isCaptionEnabled, isFacialRecognitionEnabled, isSmartSearchEnabled } from 'src/utils/misc.js';
import {
  buildRelatedAssets,
  buildRelatedRanges,
  getSelectionDates,
  getSelectionEvents,
} from 'src/utils/review-related.js';
import { REVIEW_SCENES, toScenePrompt } from 'src/utils/review-scenes.js';
import {
  DAY_START_HOURS,
  MeetingItem,
  buildMeetings,
  getAlbumSeries,
  getEventsDuring,
  getRecurringTitles,
  getSchedule,
  getSeriesMeetings,
  getSeriesWeekdays,
  isSeriesTitle,
  toClockTime,
  toEventRange,
  toMeetingClock,
  toMeetingName,
} from 'src/utils/review-series.js';
import {
  CalendarMatch,
  ScoredAlbum,
  buildReviewSuggestions,
  countSignals,
  getLocalDate,
  matchCalendarEvents,
  rankScenes,
  scoreMainAlbums,
  toNameTokens,
} from 'src/utils/review-suggestions.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const MAX_CAPTIONS = 5;

const MAX_PLACES = 3;

const MAX_PEOPLE = 4;

const MIN_RECURRING_EVENTS = 3;

const MAX_SCHEDULE_ASSETS = 3000;

const MAX_CANDIDATE_MEETINGS = 100;

const MAX_RELATED_ASSETS = 600;

type MainAlbum = { id: string; albumName: string; folderPath: string };

const sceneEmbeddingCache = new Map<string, Promise<number[][]>>();

@Injectable()
export class ReviewService extends BaseService {
  async analyze(auth: AuthDto, dto: ReviewAnalyzeDto): Promise<ReviewAnalysisResponseDto> {
    const startedAt = Date.now();
    const allowedIds = await this.checkAccess({ auth, permission: Permission.AssetRead, ids: dto.assetIds });
    const assets = await this.reviewRepository.getAssetsForAnalysis([...allowedIds]);
    if (assets.length === 0) {
      throw new BadRequestException('No photos to analyze');
    }

    const { machineLearning } = await this.getConfig({ withCache: true });
    const localDates = assets.map(({ localDateTime }) => getLocalDate(localDateTime)).toSorted();
    const instants = assets.map(({ fileCreatedAt }) => fileCreatedAt.getTime());
    const from = new Date(Math.min(...instants) - DAY_MS);
    const to = new Date(Math.max(...instants) + DAY_MS);

    const [events, calendars, mainAlbums, albumMatches, scenes, titleCounts] = await Promise.all([
      this.calendarRepository.getEventsInRange(auth.user.id, from, to),
      this.calendarRepository.getAll(auth.user.id),
      this.albumRepository.getMainAlbums(),
      this.reviewRepository.getMainAlbumMatches(assets.map(({ id }) => id)),
      this.getScenes(assets, machineLearning),
      this.calendarRepository.getEventTitles(auth.user.id),
    ]);

    const calendarEvents = matchCalendarEvents(events, assets);
    const people = countSignals(
      assets.map(({ people }) => people.map(({ name }) => name)),
      MAX_PEOPLE,
    );
    const places = countSignals(
      assets.map(({ city, state, country }) => [city ?? state ?? country].filter((place): place is string => !!place)),
      MAX_PLACES,
    );
    const renderedCaptions = await this.captionRepository.getForRender(assets.map(({ id }) => id));
    const captions = [
      ...new Set(
        renderedCaptions
          .map(({ caption, phrases, faces }) => renderCaption(caption, phrases, faces).trim())
          .filter((caption) => !!caption),
      ),
    ].slice(0, MAX_CAPTIONS);

    const date = localDates[0];
    const endDate = localDates.at(-1)!;
    const firstAsset = assets.toSorted((a, b) => a.localDateTime.getTime() - b.localDateTime.getTime())[0];
    const meetingDate = toMeetingClock(firstAsset.localDateTime).date;
    const seriesWeekdays = getSeriesWeekdays(mainAlbums);
    const seriesNames = new Set(seriesWeekdays.keys());
    const albumSeries = new Map(
      albumMatches.flatMap((album) => {
        const series = getAlbumSeries(album.folderPath, seriesNames);
        if (!series) {
          return [];
        }

        const weekday = seriesWeekdays.get(series.series.toLocaleLowerCase('de'))?.weekday ?? null;
        return [[album.id, { series: series.series, weekday }] as const];
      }),
    );
    const albums = scoreMainAlbums({
      date,
      endDate,
      albums: albumMatches,
      calendarEvents,
      people,
      places,
      scenes,
      albumSeries,
      meetingWeekday: getSchedule(assets)?.weekday ?? null,
    }).map((album) => ({
      ...album,
      targetFolderPath: this.getSeriesTarget({
        album,
        seriesNames,
        mainAlbums,
        meetingDate,
        calendarEvents,
        titleCounts,
      }),
    }));
    const suggestions = buildReviewSuggestions({
      date,
      endDate,
      total: assets.length,
      mainAlbums,
      scoredAlbums: albums,
      calendarEvents,
      people,
      places,
      scenes,
    });

    return {
      date,
      endDate,
      suggestions,
      albums,
      calendarEvents,
      people,
      places,
      scenes: scenes.map(({ label, score }) => ({ label, count: Math.round(score * 100) })),
      captions,
      recurring: this.getRecurring(calendarEvents, titleCounts),
      status: {
        total: assets.length,
        withPreview: assets.filter(({ hasPreview }) => hasPreview).length,
        withSmartSearch: assets.filter(({ embedding }) => !!embedding).length,
        withFaces: assets.filter(({ facesRecognizedAt }) => !!facesRecognizedAt).length,
        withCaption: assets.filter(({ caption }) => !!caption).length,
        smartSearchEnabled: isSmartSearchEnabled(machineLearning),
        facesEnabled: isFacialRecognitionEnabled(machineLearning),
        captionEnabled: isCaptionEnabled(machineLearning),
        calendarCount: calendars.length,
        durationMs: Date.now() - startedAt,
      },
    };
  }

  async getSources(auth: AuthDto): Promise<ReviewSourceResponseDto[]> {
    const mediaLocation = StorageCore.getMediaLocation().replace(/\/+$/, '');
    const rows = await this.reviewRepository.getUnsortedSources(auth.user.id, mediaLocation);
    return rows.map(({ path: folderPath, libraryName, count }) => ({
      path: folderPath,
      name: path.posix.basename(folderPath) || folderPath,
      libraryName,
      count: Number(count),
    }));
  }

  getFolders(auth: AuthDto): Promise<string[]> {
    return this.reviewRepository.getUnsortedFolders(auth.user.id);
  }

  async getFolderAssets(auth: AuthDto, dto: ReviewFolderDto): Promise<AssetResponseDto[]> {
    const assets = await this.reviewRepository.getUnsortedAssetsInFolder(auth.user.id, dto.path);
    return assets.map((asset) => mapAsset(asset, { auth }));
  }

  async prepare(auth: AuthDto, dto: ReviewAnalyzeDto): Promise<ReviewPrepareResponseDto> {
    const allowedIds = await this.checkAccess({ auth, permission: Permission.AssetRead, ids: dto.assetIds });
    const assets = await this.reviewRepository.getAssetsForAnalysis([...allowedIds]);
    const { machineLearning } = await this.getConfig({ withCache: true });

    const jobs: JobItem[] = [];
    for (const asset of assets) {
      const data = { id: asset.id };
      if (!asset.hasPreview) {
        jobs.push({ name: JobName.AssetGenerateThumbnails, data: { ...data, notify: true } });
        continue;
      }

      if (!asset.embedding && isSmartSearchEnabled(machineLearning)) {
        jobs.push({ name: JobName.SmartSearch, data });
      }

      if (!asset.facesRecognizedAt && isFacialRecognitionEnabled(machineLearning)) {
        jobs.push({ name: JobName.AssetDetectFaces, data });
      }

      if (!asset.caption && isCaptionEnabled(machineLearning)) {
        jobs.push({ name: JobName.Caption, data });
      }
    }

    await this.jobRepository.queueAll(jobs);
    return { queued: jobs.length };
  }

  async sort(auth: AuthDto, dto: ReviewSortDto): Promise<ReviewSortResponseDto> {
    const admin = await this.userRepository.getAdmin();
    if (!admin || admin.id !== auth.user.id) {
      throw new BadRequestException('Only the admin can sort photos into the library');
    }

    const target = toSortFolder(dto.folderPath, await getStorageLabels(this.userRepository));
    if (!target) {
      throw new BadRequestException('This folder cannot be used for sorting');
    }

    const allowedIds = await this.checkAccess({ auth, permission: Permission.AssetUpdate, ids: dto.assetIds });
    const files = this.createMainFolderFiles();
    const { placedIds, sortedIds } = await this.placeAssets(files, admin.id, target.folderPath, [...allowedIds]);
    await this.finishSorting(auth, admin.id, placedIds);

    const album = await this.albumRepository.getByFolderPath(target.folderPath);
    return {
      albumId: album?.id ?? null,
      folderPath: target.folderPath,
      results: this.toSortResults(dto.assetIds, allowedIds, sortedIds),
    };
  }

  async searchRelated(auth: AuthDto, dto: ReviewRelatedSearchDto): Promise<ReviewRelatedResponseDto> {
    const allowedIds = await this.checkAccess({ auth, permission: Permission.AssetRead, ids: dto.assetIds });
    const assets = await this.reviewRepository.getAssetsForAnalysis([...allowedIds]);
    if (assets.length === 0) {
      throw new BadRequestException('No photos selected');
    }

    const instants = assets.map(({ fileCreatedAt }) => fileCreatedAt.getTime());
    const events = await this.calendarRepository.getEventsInRange(
      auth.user.id,
      new Date(Math.min(...instants) - DAY_MS),
      new Date(Math.max(...instants) + DAY_MS),
    );

    const eventDate = dto.folderPath ? parseEventFolder(dto.folderPath)?.date : undefined;
    const dates = getSelectionDates(assets, eventDate);
    const selectionEvents = getSelectionEvents(events, assets);
    const ranges = buildRelatedRanges(dates, selectionEvents);
    const rows = await this.reviewRepository.getUnsortedAssetsRelated(
      auth.user.id,
      ranges.map(({ startAt, endAt, isLocal }) => ({ startAt, endAt, isLocal })),
      assets.map(({ id }) => id),
      MAX_RELATED_ASSETS,
    );

    return {
      eventTitles: [...new Set(selectionEvents.map(({ title }) => title))],
      dates,
      candidates: buildRelatedAssets(assets, ranges, rows),
    };
  }

  async searchSeries(auth: AuthDto, dto: ReviewSeriesSearchDto): Promise<ReviewSeriesResponseDto> {
    const seriesName = toSeriesName(dto.seriesName);
    if (!seriesName) {
      throw new BadRequestException('Invalid name for a recurring event');
    }

    const allowedIds = await this.checkAccess({ auth, permission: Permission.AssetRead, ids: dto.assetIds });
    const assets = await this.reviewRepository.getAssetsForAnalysis([...allowedIds]);
    if (assets.length === 0) {
      throw new BadRequestException('No photos selected');
    }

    const instants = assets.map(({ fileCreatedAt }) => fileCreatedAt.getTime());
    const [selectionEvents, titleCounts, mainAlbums] = await Promise.all([
      this.calendarRepository.getEventsInRange(
        auth.user.id,
        new Date(Math.min(...instants) - DAY_MS),
        new Date(Math.max(...instants) + DAY_MS),
      ),
      this.calendarRepository.getEventTitles(auth.user.id),
      this.albumRepository.getMainAlbums(),
    ]);

    const seriesTokens = toNameTokens(seriesName);
    const knownTitles = getRecurringTitles(matchCalendarEvents(selectionEvents, assets), titleCounts);
    const calendarTitles = titleCounts
      .map(({ title }) => title)
      .filter((title) => isSeriesTitle(seriesTokens, knownTitles, title))
      .toSorted((a, b) => a.localeCompare(b));
    const seriesEvents = await this.calendarRepository.getEventsByTitles(auth.user.id, calendarTitles);
    const schedule = getSchedule(assets);

    const selectedIds = new Set(assets.map(({ id }) => id));
    const [eventAssets, scheduleAssets] = await Promise.all([
      this.reviewRepository.getUnsortedAssetsDuring(
        auth.user.id,
        seriesEvents.map((event) => toEventRange(event)),
      ),
      schedule
        ? this.reviewRepository.getUnsortedAssetsOnSchedule(
            auth.user.id,
            { ...schedule, dayStartHours: DAY_START_HOURS },
            MAX_SCHEDULE_ASSETS,
          )
        : [],
    ]);

    const candidates = new Map<string, MeetingItem>();
    const getCandidate = ({ id, localDateTime }: { id: string; localDateTime: Date }) => {
      const item = candidates.get(id) ?? { id, localDateTime, events: [], bySchedule: false };
      candidates.set(id, item);
      return item;
    };
    for (const row of eventAssets) {
      if (!selectedIds.has(row.id)) {
        getCandidate(row).events.push(seriesEvents[row.index]);
      }
    }
    for (const row of scheduleAssets) {
      if (!selectedIds.has(row.id)) {
        getCandidate(row).bySchedule = true;
      }
    }

    const existingNames = new Map(
      [...getSeriesMeetings(mainAlbums, seriesName)].map(([date, { name }]) => [date, name] as const),
    );
    const meetingInput = { seriesTokens, knownTitles, schedule, existingNames };
    const selection = buildMeetings({
      ...meetingInput,
      schedule: null,
      items: assets.map((asset) => ({
        id: asset.id,
        localDateTime: asset.localDateTime,
        events: getEventsDuring(seriesEvents, asset),
        bySchedule: false,
      })),
    });
    const candidateMeetings = buildMeetings({ ...meetingInput, items: [...candidates.values()] }).slice(
      0,
      MAX_CANDIDATE_MEETINGS,
    );

    return {
      seriesName,
      selection,
      candidates: candidateMeetings,
      calendarTitles,
      schedule: schedule && {
        weekday: schedule.weekday,
        from: toClockTime(schedule.fromMinute),
        to: toClockTime(schedule.toMinute),
      },
    };
  }

  async sortSeries(auth: AuthDto, dto: ReviewSeriesSortDto): Promise<ReviewSeriesSortResponseDto> {
    const admin = await this.userRepository.getAdmin();
    if (!admin || admin.id !== auth.user.id) {
      throw new BadRequestException('Only the admin can sort photos into the library');
    }

    const seriesName = toSeriesName(dto.seriesName);
    const assetIds = dto.meetings.flatMap(({ assetIds }) => assetIds);
    if (!seriesName || assetIds.length > 5000) {
      throw new BadRequestException('Invalid recurring event');
    }

    const storageLabels = await getStorageLabels(this.userRepository);
    const existing = getSeriesMeetings(await this.albumRepository.getMainAlbums(), seriesName);
    const meetings = new Map<string, { date: string; name: string; assetIds: string[] }>();
    for (const { date, name, assetIds: meetingAssetIds } of dto.meetings) {
      const meeting = meetings.get(date) ?? { date, name: '', assetIds: [] };
      meeting.name ||= name.trim();
      meeting.assetIds.push(...meetingAssetIds);
      meetings.set(date, meeting);
    }

    const targets = [...meetings.values()].map((meeting) => {
      const folderPath =
        existing.get(meeting.date)?.folderPath ?? buildEventFolder(meeting.date, meeting.name, seriesName)?.folderPath;
      const target = folderPath && toSortFolder(folderPath, storageLabels);
      if (!target) {
        throw new BadRequestException(`Invalid meeting ${meeting.date}`);
      }

      return { folderPath: target.folderPath, assetIds: meeting.assetIds };
    });

    const allowedIds = await this.checkAccess({ auth, permission: Permission.AssetUpdate, ids: assetIds });
    const files = this.createMainFolderFiles();
    const placedIds: string[] = [];
    const sortedIds = new Set<string>();
    for (const target of targets) {
      const ids = target.assetIds.filter((id) => allowedIds.has(id) && !sortedIds.has(id));
      const placed = await this.placeAssets(files, admin.id, target.folderPath, ids);
      placedIds.push(...placed.placedIds);
      for (const id of placed.sortedIds) {
        sortedIds.add(id);
      }
    }

    await this.finishSorting(auth, admin.id, placedIds);

    return {
      folderPaths: [...new Set(targets.map(({ folderPath }) => folderPath))],
      results: this.toSortResults([...new Set(assetIds)], allowedIds, sortedIds),
    };
  }

  private getRecurring(calendarEvents: CalendarMatch[], titleCounts: { title: string; count: number | string }[]) {
    const counts = new Map(titleCounts.map(({ title, count }) => [title, Number(count)]));
    const event = calendarEvents.find(
      ({ title, isAllDay }) => !isAllDay && (counts.get(title) ?? 0) >= MIN_RECURRING_EVENTS,
    );
    return event ? { title: event.title, count: counts.get(event.title)! } : null;
  }

  private getSeriesTarget({
    album,
    seriesNames,
    mainAlbums,
    meetingDate,
    calendarEvents,
    titleCounts,
  }: {
    album: ScoredAlbum;
    seriesNames: Set<string>;
    mainAlbums: MainAlbum[];
    meetingDate: string;
    calendarEvents: CalendarMatch[];
    titleCounts: { title: string; count: number | string }[];
  }) {
    const series = getAlbumSeries(album.folderPath, seriesNames);
    if (!series || series.date === meetingDate) {
      return null;
    }

    const existing = getSeriesMeetings(mainAlbums, series.series).get(meetingDate);
    if (existing) {
      return existing.folderPath === album.folderPath ? null : existing.folderPath;
    }

    const seriesTokens = toNameTokens(series.series);
    const knownTitles = getRecurringTitles(calendarEvents, titleCounts);
    const name =
      calendarEvents
        .filter(({ title }) => isSeriesTitle(seriesTokens, knownTitles, title))
        .map(({ title }) => toMeetingName(seriesTokens, knownTitles, title))
        .find(Boolean) ?? '';
    return buildEventFolder(meetingDate, name, series.series)?.folderPath ?? null;
  }

  private async placeAssets(files: MainFolderFiles, ownerId: string, folderPath: string, ids: string[]) {
    const folder = path.join(getFolderSyncRoot(), folderPath);
    const placedIds: string[] = [];
    const sortedIds = new Set<string>();
    for (const id of ids) {
      const placedId = await files.place(id, ownerId, folder);
      if (!placedId) {
        continue;
      }

      placedIds.push(placedId);
      sortedIds.add(id);
    }

    return { placedIds, sortedIds };
  }

  private async finishSorting(auth: AuthDto, ownerId: string, placedIds: string[]) {
    const changedAlbumIds = await this.reconcileMainAlbums(ownerId, placedIds);
    if (placedIds.length > 0) {
      await this.albumRepository.updateThumbnails();
    }

    this.resourceRepository.send({
      userIds: [auth.user.id],
      changed: [
        Resource.assets(),
        Resource.albums(),
        ...ASSET_VISIBILITY_DEPENDENT_PATHS,
        ...changedAlbumIds.map((id) => Resource.album({ id })),
      ],
    });
  }

  private toSortResults(assetIds: string[], allowedIds: Set<string>, sortedIds: Set<string>) {
    return assetIds.map((id): BulkIdResponseDto => {
      if (sortedIds.has(id)) {
        return { id, success: true };
      }

      return {
        id,
        success: false,
        error: allowedIds.has(id) ? BulkIdErrorReason.UNKNOWN : BulkIdErrorReason.NO_PERMISSION,
      };
    });
  }

  private async getScenes(
    assets: { embedding: string | null }[],
    machineLearning: Awaited<ReturnType<BaseService['getConfig']>>['machineLearning'],
  ) {
    const embeddings = assets
      .map(({ embedding }) => embedding)
      .filter((embedding): embedding is string => !!embedding)
      .map((embedding) => JSON.parse(embedding) as number[]);
    if (embeddings.length === 0 || !isSmartSearchEnabled(machineLearning)) {
      return [];
    }

    try {
      const sceneEmbeddings = await this.getSceneEmbeddings(machineLearning.clip);
      return rankScenes(embeddings, sceneEmbeddings, REVIEW_SCENES);
    } catch (error) {
      this.logger.warn(`Unable to detect scenes: ${error}`);
      return [];
    }
  }

  private getSceneEmbeddings(clip: { modelName: string }) {
    let embeddings = sceneEmbeddingCache.get(clip.modelName);
    if (!embeddings) {
      embeddings = Promise.all(
        REVIEW_SCENES.map(async (scene) => {
          const embedding = await this.machineLearningRepository.encodeText(toScenePrompt(scene), {
            modelName: clip.modelName,
            language: 'en',
          });
          return JSON.parse(embedding) as number[];
        }),
      );
      embeddings.catch(() => sceneEmbeddingCache.delete(clip.modelName));
      sceneEmbeddingCache.set(clip.modelName, embeddings);
    }

    return embeddings;
  }

  private createMainFolderFiles() {
    return new MainFolderFiles({
      assetRepository: this.assetRepository,
      assetJobRepository: this.assetJobRepository,
      cryptoRepository: this.cryptoRepository,
      jobRepository: this.jobRepository,
      reviewRepository: this.reviewRepository,
      storageRepository: this.storageRepository,
      userRepository: this.userRepository,
      storageCore: this.storageCore,
      logger: this.logger,
    });
  }

  private async reconcileMainAlbums(ownerId: string, assetIds: string[]) {
    if (assetIds.length === 0) {
      return [];
    }

    const reconciler = new MainAlbumReconciler({
      albumRepository: this.albumRepository,
      databaseRepository: this.databaseRepository,
      storageRepository: this.storageRepository,
      userRepository: this.userRepository,
      logger: this.logger,
    });
    return reconciler.reconcile(ownerId, await this.assetRepository.getMainAlbumMemberships(assetIds));
  }
}
