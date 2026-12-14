import { invalidateAlbums } from '#lib/queries/album.query.ts';
import { asMutation, queryClient } from '#lib/queries/client.ts';
import { QueryKeys } from '#lib/queries/query-keys.ts';
import {
  analyzeAssets,
  getAssetCaption,
  getReviewFolderAssets,
  getReviewFolders,
  getReviewSources,
  prepareAssetsForReview,
  searchReviewRelated,
  searchReviewSeries,
  sortAssets,
  sortReviewSeries,
} from '@immich/sdk';
import { queryOptions } from '@tanstack/svelte-query';

export const getAssetCaptionQuery = (id: string) =>
  queryOptions({
    queryKey: QueryKeys.assetCaption({ id }),
    queryFn: ({ signal }) => getAssetCaption({ id }, { signal }),
  });

export const analyzeAssetsQuery = (assetIds: string[]) =>
  queryOptions({
    queryKey: QueryKeys.reviewAnalysis(assetIds),
    queryFn: ({ signal }) => analyzeAssets({ reviewAnalyzeDto: { assetIds } }, { signal }),
    staleTime: 0,
    gcTime: 0,
  });

export const prepareAssetsMutation = () =>
  asMutation(prepareAssetsForReview, {
    meta: { success: { toast: 'review_analysis_queued' }, error: { toast: 'errors.unable_to_queue_analysis' } },
  });

export const sortAssetsMutation = () =>
  asMutation(sortAssets, {
    onSuccess: () => Promise.all([invalidateAlbums(), invalidateReview()]),
    meta: { error: { toast: 'errors.unable_to_sort_assets' } },
  });

export const searchRelatedMutation = () =>
  asMutation(searchReviewRelated, { meta: { error: { toast: 'errors.unable_to_search_related' } } });

export const searchSeriesMutation = () =>
  asMutation(searchReviewSeries, { meta: { error: { toast: 'errors.unable_to_search_series' } } });

export const sortSeriesMutation = () =>
  asMutation(sortReviewSeries, {
    onSuccess: () => Promise.all([invalidateAlbums(), invalidateReview()]),
    meta: { error: { toast: 'errors.unable_to_sort_assets' } },
  });

export const getReviewSourcesQuery = () =>
  queryOptions({
    queryKey: QueryKeys.reviewSources(),
    queryFn: ({ signal }) => getReviewSources({ signal }),
  });

export const getReviewFoldersQuery = () =>
  queryOptions({
    queryKey: QueryKeys.reviewFolders(),
    queryFn: ({ signal }) => getReviewFolders({ signal }),
  });

export const getReviewFolderAssetsQuery = (path: string) =>
  queryOptions({
    queryKey: QueryKeys.reviewFolderAssets({ path }),
    queryFn: ({ signal }) => getReviewFolderAssets({ path }, { signal }),
  });

export const invalidateReview = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: QueryKeys.reviewSources() }),
    queryClient.invalidateQueries({ queryKey: QueryKeys.reviewFolders() }),
    queryClient.invalidateQueries({ queryKey: QueryKeys.reviewFolderAssets() }),
  ]);
