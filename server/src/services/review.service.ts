import { BadRequestException, Injectable } from '@nestjs/common';
import path from 'node:path';
import { ASSET_VISIBILITY_DEPENDENT_PATHS } from 'src/constants.js';
import { BulkIdErrorReason, BulkIdResponseDto } from 'src/dtos/asset-ids.response.dto.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import {
  ReviewAnalysisResponseDto,
  ReviewAnalyzeDto,
  ReviewPrepareResponseDto,
  ReviewSortDto,
  ReviewSortResponseDto,
} from 'src/dtos/review.dto.js';
import { JobName, Permission } from 'src/enum.js';
import { Resource } from 'src/resource-paths.js';
import { BaseService } from 'src/services/base.service.js';
import type { JobItem } from 'src/types.js';
import { renderCaption } from 'src/utils/caption.js';
import { MainAlbumReconciler, getStorageLabels } from 'src/utils/main-album-reconciler.js';
import { MainFolderFiles } from 'src/utils/main-folder-files.js';
import { getFolderSyncRoot, toSortFolder } from 'src/utils/main-folder.js';
import { isCaptionEnabled, isFacialRecognitionEnabled, isSmartSearchEnabled } from 'src/utils/misc.js';
import { REVIEW_SCENES, toScenePrompt } from 'src/utils/review-scenes.js';
import {
  buildReviewSuggestions,
  countSignals,
  getLocalDate,
  matchCalendarEvents,
  rankScenes,
} from 'src/utils/review-suggestions.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const MAX_CAPTIONS = 5;

const MAX_PLACES = 3;

const MAX_PEOPLE = 4;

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

    const [events, calendars, mainAlbums, scenes] = await Promise.all([
      this.calendarRepository.getEventsInRange(auth.user.id, from, to),
      this.calendarRepository.getAll(auth.user.id),
      this.albumRepository.getMainAlbums(),
      this.getScenes(assets, machineLearning),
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
    const suggestions = buildReviewSuggestions({
      date,
      endDate,
      total: assets.length,
      mainAlbums,
      calendarEvents,
      people,
      places,
      scenes,
    });

    return {
      date,
      endDate,
      suggestions,
      calendarEvents,
      people,
      places,
      scenes: scenes.map(({ label, score }) => ({ label, count: Math.round(score * 100) })),
      captions,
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
    const folder = path.join(getFolderSyncRoot(), target.folderPath);
    const files = this.createMainFolderFiles();
    const placedIds: string[] = [];
    const sortedIds = new Set<string>();
    for (const id of allowedIds) {
      const placedId = await files.place(id, admin.id, folder);
      if (!placedId) {
        continue;
      }

      placedIds.push(placedId);
      sortedIds.add(id);
    }

    const changedAlbumIds = await this.reconcileMainAlbums(admin.id, placedIds);
    if (placedIds.length > 0) {
      await this.albumRepository.updateThumbnails();
    }

    const album = await this.albumRepository.getByFolderPath(target.folderPath);
    this.resourceRepository.send({
      userIds: [auth.user.id],
      changed: [
        Resource.assets(),
        Resource.albums(),
        ...ASSET_VISIBILITY_DEPENDENT_PATHS,
        ...changedAlbumIds.map((id) => Resource.album({ id })),
      ],
    });

    return {
      albumId: album?.id ?? null,
      folderPath: target.folderPath,
      results: dto.assetIds.map((id): BulkIdResponseDto => {
        if (sortedIds.has(id)) {
          return { id, success: true };
        }

        return {
          id,
          success: false,
          error: allowedIds.has(id) ? BulkIdErrorReason.UNKNOWN : BulkIdErrorReason.NO_PERMISSION,
        };
      }),
    };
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
