import { queryClient } from '#lib/queries/client.ts';
import { getStacksQuery } from '#lib/queries/stack.query.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { getFormatter } from '#lib/utils/i18n.ts';
import type { PageLoad } from './$types';

export const load = (async ({ url, untrack }) => {
  await authenticate(untrack(() => url));
  await queryClient.query({ ...getStacksQuery(), staleTime: 0 });
  const $t = await getFormatter();

  return {
    meta: {
      title: $t('view_stacks'),
    },
  };
}) satisfies PageLoad;
