<script lang="ts">
  import AssetViewerEvents from '#lib/components/AssetViewerEvents.svelte';
  import OnEvents from '#lib/components/OnEvents.svelte';
  import AssetSummary from '#lib/components/assets/AssetSummary.svelte';
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import LoadMoreTrigger from '#lib/elements/LoadMoreTrigger.svelte';
  import Portal from '#lib/elements/Portal.svelte';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { getStacksQuery, invalidateStacks } from '#lib/queries/stack.query.ts';
  import { handleDeleteStack } from '#lib/services/stack.service.ts';
  import { locale } from '#lib/stores/preferences.store.ts';
  import { handlePromiseError } from '#lib/utils.ts';
  import { navigateToAsset } from '#lib/utils/asset-utils.ts';
  import { navigate } from '#lib/utils/navigation.ts';
  import { Button, Text } from '@immich/ui';
  import { mdiImageOffOutline } from '@mdi/js';
  import { orderBy } from 'lodash-es';
  import { t } from 'svelte-i18n';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();

  const PageSize = 50;

  let visibleCount = $state(PageSize);

  const query = createPreloadedQuery(getStacksQuery);
  const stacks = $derived(
    orderBy(
      query.data.filter(({ assets }) => assets.length > 1),
      ({ assets }) => assets[0].localDateTime,
      'desc',
    ),
  );
  const viewedIndex = $derived(
    stacks.findIndex(({ assets }) => assets.some(({ id }) => id === assetViewerManager.asset?.id)),
  );
  const assetCursor = $derived({
    current: assetViewerManager.asset!,
    nextAsset: viewedIndex === -1 ? undefined : stacks[viewedIndex + 1]?.assets[0],
    previousAsset: viewedIndex === -1 ? undefined : stacks[viewedIndex - 1]?.assets[0],
  });

  const onRandom = async () => {
    if (stacks.length === 0) {
      return;
    }
    const [asset] = stacks[Math.floor(Math.random() * stacks.length)].assets;
    await navigateToAsset(asset);
    return { id: asset.id };
  };

  const onClose = () => {
    assetViewerManager.showAssetViewer(false);
    handlePromiseError(navigate({ targetRoute: 'current', assetId: null }));
  };

  const onAssetLeave = async ({ reason }: { reason: string }) => {
    if (reason !== 'trash') {
      return;
    }

    if (!(await navigateToAsset(assetCursor.nextAsset)) && !(await navigateToAsset(assetCursor.previousAsset))) {
      onClose();
    }
  };
</script>

<OnEvents onAssetsDelete={() => void invalidateStacks()} />
<AssetViewerEvents {onAssetLeave} />

<UserPageLayout title={data.meta.title + ` (${stacks.length.toLocaleString($locale)})`} scrollbar={true}>
  {#if stacks.length > 0}
    <ul class="mx-auto mb-16 grid max-w-7xl gap-4 xl:grid-cols-2">
      {#each stacks.slice(0, visibleCount) as stack (stack.id)}
        <li class="flex min-w-0 flex-col gap-3 rounded-2xl border px-5 py-4" data-testid="stack">
          <div class="flex items-center justify-between gap-4">
            <Text size="small" color="muted">{$t('assets_count', { values: { count: stack.assets.length } })}</Text>
            <Button
              size="small"
              variant="ghost"
              color="secondary"
              leadingIcon={mdiImageOffOutline}
              onclick={() => handleDeleteStack(stack)}
            >
              {$t('unstack')}
            </Button>
          </div>
          <div class="flex gap-4 overflow-x-auto p-1">
            {#each stack.assets as asset (asset.id)}
              <button
                type="button"
                class="flex shrink-0 cursor-pointer flex-col rounded-xl text-start"
                aria-label={$t('view')}
                title={asset.originalPath}
                onclick={() => navigateToAsset(asset)}
              >
                <AssetSummary {asset} />
              </button>
            {/each}
          </div>
        </li>
      {/each}
    </ul>

    {#if visibleCount < stacks.length}
      {#key visibleCount}
        <LoadMoreTrigger onVisible={() => (visibleCount += PageSize)} />
      {/key}
    {/if}
  {:else}
    <p class="flex place-content-center place-items-center text-center text-lg dark:text-white">
      {$t('no_stacks_found')}
    </p>
  {/if}
</UserPageLayout>

{#if assetViewerManager.isViewing}
  {#await import('#lib/components/asset-viewer/AssetViewer.svelte') then { default: AssetViewer }}
    <Portal target="body">
      <AssetViewer cursor={assetCursor} withStacked showNavigation={stacks.length > 1} {onRandom} {onClose} />
    </Portal>
  {/await}
{/if}
