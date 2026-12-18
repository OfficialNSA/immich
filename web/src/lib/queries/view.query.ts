import { invalidateAlbums } from '#lib/queries/album.query.ts';
import { asMutation, queryClient } from '#lib/queries/client.ts';
import { QueryKeys } from '#lib/queries/query-keys.ts';
import { invalidateReview } from '#lib/queries/review.query.ts';
import { TreeNode } from '#lib/utils/tree-utils.ts';
import {
  excludeFolder,
  getAssetsByOriginalPath,
  getExcludedFolders,
  getUniqueOriginalPaths,
  includeFolder,
} from '@immich/sdk';
import { queryOptions } from '@tanstack/svelte-query';

export const toFolderTree = (paths: string[], excludedPaths: string[]) => {
  const tree = TreeNode.fromPaths(paths, excludedPaths);
  tree.collapse();
  return tree;
};

export const getUniqueOriginalPathsQuery = () =>
  queryOptions({
    queryKey: QueryKeys.folderPaths(),
    queryFn: ({ signal }) => getUniqueOriginalPaths({ signal }),
  });

export const getExcludedFoldersQuery = () =>
  queryOptions({
    queryKey: QueryKeys.folderExclusions(),
    queryFn: ({ signal }) => getExcludedFolders({ signal }),
  });

export const getAssetsByOriginalPathQuery = (path: string) =>
  queryOptions({
    queryKey: QueryKeys.folderAssets({ path }),
    queryFn: ({ signal }) => getAssetsByOriginalPath({ path }, { signal }),
  });

const invalidateFolderVisibility = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: QueryKeys.folderPaths() }),
    queryClient.invalidateQueries({ queryKey: QueryKeys.folderExclusions() }),
    queryClient.invalidateQueries({ queryKey: QueryKeys.folderAssets({}) }),
    invalidateAlbums(),
    invalidateReview(),
  ]);

export const excludeFolderMutation = () =>
  asMutation(excludeFolder, {
    onSuccess: invalidateFolderVisibility,
    meta: { success: { toast: 'folder_excluded' }, error: { toast: 'errors.unable_to_exclude_folder' } },
  });

export const includeFolderMutation = () =>
  asMutation(includeFolder, {
    onSuccess: invalidateFolderVisibility,
    meta: { success: { toast: 'folder_included' }, error: { toast: 'errors.unable_to_include_folder' } },
  });
