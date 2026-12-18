import { QueryParameter } from '#lib/constants.ts';
import { queryClient } from '#lib/queries/client.ts';
import { QueryKeys } from '#lib/queries/query-keys.ts';
import {
  getAssetsByOriginalPathQuery,
  getExcludedFoldersQuery,
  getUniqueOriginalPathsQuery,
  toFolderTree,
} from '#lib/queries/view.query.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { getFormatter } from '#lib/utils/i18n.ts';
import type { PageLoad } from './$types';

export const load = (async ({ url }) => {
  await authenticate(url);
  const [paths, excludedPaths, $t] = await Promise.all([
    queryClient.query(getUniqueOriginalPathsQuery()),
    queryClient.query(getExcludedFoldersQuery()),
    getFormatter(),
  ]);

  let tree = toFolderTree(paths, excludedPaths);
  const path = url.searchParams.get(QueryParameter.PATH);
  if (path) {
    tree = tree.traverse(path);
  } else if (path === null) {
    queryClient.removeQueries({ queryKey: QueryKeys.folderAssets({}) });
  }

  const pathAssets = tree.hasAssets ? await queryClient.query(getAssetsByOriginalPathQuery(tree.path)) : null;

  return {
    tree,
    pathAssets,
    meta: {
      title: $t('folders'),
    },
  };
}) satisfies PageLoad;
