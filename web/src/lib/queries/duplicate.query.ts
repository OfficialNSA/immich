import { asMutation, queryClient } from '#lib/queries/client.ts';
import { QueryKeys } from '#lib/queries/query-keys.ts';
import {
  deleteDuplicates,
  getAssetDuplicates,
  resolveDuplicates,
  restoreDuplicates,
  type DuplicateResponseDto,
} from '@immich/sdk';
import { queryOptions, type MutationMeta } from '@tanstack/svelte-query';

export const getAssetDuplicatesQuery = () =>
  queryOptions({
    queryKey: QueryKeys.duplicates(),
    queryFn: ({ signal }) => getAssetDuplicates({ signal }),
    structuralSharing: false,
  });

export const setDuplicateGroups = (duplicates: DuplicateResponseDto[]) =>
  queryClient.setQueryData(getAssetDuplicatesQuery().queryKey, duplicates);

export const removeDuplicateGroups = (ids: string[]) => {
  const removed = new Set(ids);
  queryClient.setQueryData(getAssetDuplicatesQuery().queryKey, (duplicates) =>
    duplicates?.filter(({ duplicateId }) => !removed.has(duplicateId)),
  );
};

export const resolveDuplicatesMutation = () =>
  asMutation(resolveDuplicates, {
    onSuccess: (results) => removeDuplicateGroups(results.filter(({ success }) => success).map(({ id }) => id)),
    meta: { error: { toast: 'errors.unable_to_resolve_duplicate' } },
  });

export const deleteDuplicatesMutation = (meta?: MutationMeta) =>
  asMutation(deleteDuplicates, {
    onSuccess: (_, [{ bulkIdsDto }]) => removeDuplicateGroups(bulkIdsDto.ids),
    meta: meta ?? {
      success: { toast: 'resolved_all_duplicates' },
      error: { toast: 'errors.unable_to_resolve_duplicate' },
    },
  });

export const restoreDuplicatesMutation = () =>
  asMutation(restoreDuplicates, { meta: { error: { toast: 'errors.unable_to_undo_last' } } });
