import { invalidateAlbums } from '#lib/queries/album.query.ts';
import { asMutation } from '#lib/queries/client.ts';
import { QueryKeys } from '#lib/queries/query-keys.ts';
import { analyzeAssets, getAssetCaption, prepareAssetsForReview, sortAssets } from '@immich/sdk';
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
    onSuccess: () => invalidateAlbums(),
    meta: { error: { toast: 'errors.unable_to_sort_assets' } },
  });
