<script lang="ts">
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { getAssetInfoQuery } from '#lib/queries/asset.query.ts';
  import { queryClient } from '#lib/queries/client.ts';
  import {
    computeDifferingMetadataFields,
    countDifferingMetadataItems,
    type DifferingMetadataFields,
  } from '#lib/utils/duplicate-utils.ts';
  import { navigate } from '#lib/utils/navigation.ts';
  import type { AssetResponseDto, DuplicateResponseDto } from '@immich/sdk';
  import { Button, Icon, shortcuts } from '@immich/ui';
  import { mdiCheck, mdiChevronDown, mdiChevronUp, mdiImageMultipleOutline, mdiTrashCanOutline } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import DuplicateAsset from './DuplicateAsset.svelte';
  import type { DuplicateReview } from './duplicate-review.svelte.ts';
  import { toPressShortcut } from './duplicate-shortcut.ts';

  interface Props {
    group: DuplicateResponseDto;
    review: DuplicateReview;
    showMore: boolean;
    areShortcutsEnabled: boolean;
    onResolve: () => void;
    onTrashAll: () => void;
    onKeepAll: () => void;
    onStack: () => void;
    onViewSimilar?: () => void;
  }

  let {
    group,
    review,
    areShortcutsEnabled,
    onResolve,
    onTrashAll,
    onKeepAll,
    onStack,
    onViewSimilar,
    showMore = $bindable(),
  }: Props = $props();

  const assets = $derived(group.assets);
  const selectedAssetIds = $derived(new Set(review.getKeepAssetIds(group)));
  const trashCount = $derived(assets.length - selectedAssetIds.size);
  const canStack = $derived(selectedAssetIds.size === 1);
  const preselectedAsset = $derived(assets.find(({ id }) => selectedAssetIds.has(id)) ?? assets[0]);

  const InitialVisibleCount = 5;

  const differingMetadataFields: DifferingMetadataFields = $derived(computeDifferingMetadataFields(assets));
  const differingCount = $derived(countDifferingMetadataItems(differingMetadataFields));
  const hasMore = $derived(differingCount > InitialVisibleCount);

  const onSelectAsset = ({ id }: AssetResponseDto) => review.toggleKeep(group, id);

  const onSelectNone = () => review.setKeepAssetIds(group, []);

  const onSelectAll = () =>
    review.setKeepAssetIds(
      group,
      assets.map(({ id }) => id),
    );

  const onViewAsset = async ({ id }: AssetResponseDto) => {
    const asset = await queryClient.query(getAssetInfoQuery({ ...authManager.params, id }));
    assetViewerManager.setAsset(asset);
    await navigate({ targetRoute: 'current', assetId: asset.id });
  };

  const shortcutList = $derived.by(() => {
    if (!areShortcutsEnabled) {
      return [];
    }

    const options = [
      toPressShortcut('a', onTrashAll),
      toPressShortcut('s', onKeepAll),
      toPressShortcut('q', () => void onViewAsset(preselectedAsset)),
    ];
    if (canStack) {
      options.push(toPressShortcut('d', onStack));
    }
    if (onViewSimilar) {
      options.push(toPressShortcut('w', onViewSimilar));
    }
    return options;
  });
</script>

<svelte:window {@attach shortcuts(shortcutList)} />

<div class="px-0.2 mx-auto mb-4 max-w-5xl rounded-3xl border border-gray-300 py-6 dark:border-2 dark:border-gray-700">
  <div class="mb-4 flex w-full flex-wrap place-content-end justify-between gap-y-6 px-6">
    <!-- MARK ALL BUTTONS -->
    <div class="flex text-xs text-black">
      <Button class="rounded-s-full" size="small" color="primary" leadingIcon={mdiCheck} onclick={onSelectAll}>
        {$t('select_keep_all')}
      </Button>
      <Button
        class="rounded-e-full"
        size="small"
        color="secondary"
        leadingIcon={mdiTrashCanOutline}
        onclick={onSelectNone}
      >
        {$t('select_trash_all')}
      </Button>
    </div>

    <!-- CONFIRM BUTTONS -->
    <div class="flex text-xs text-black">
      {#if trashCount === 0}
        <Button
          size="small"
          leadingIcon={mdiCheck}
          color="success"
          class="flex place-items-center gap-2 rounded-s-full"
          onclick={onResolve}
        >
          {$t('keep_all')}
        </Button>
      {:else}
        <Button size="small" color="danger" leadingIcon={mdiTrashCanOutline} class="rounded-s-full" onclick={onResolve}>
          {trashCount === assets.length ? $t('trash_all') : $t('trash_count', { values: { count: trashCount } })}
        </Button>
      {/if}
      <Button
        size="small"
        color="primary"
        leadingIcon={mdiImageMultipleOutline}
        class="rounded-e-full"
        onclick={onStack}
        disabled={!canStack}
      >
        {$t('stack')}
      </Button>
    </div>
  </div>

  <div class="overflow-x-auto p-2">
    <div class="mx-auto flex w-fit min-w-full flex-nowrap place-items-start justify-center gap-1">
      {#each assets as asset (asset.id)}
        <DuplicateAsset
          {asset}
          {onSelectAsset}
          isSelected={selectedAssetIds.has(asset.id)}
          {onViewAsset}
          {differingMetadataFields}
          {showMore}
          initialVisibleCount={InitialVisibleCount}
        />
      {/each}
    </div>
  </div>

  {#if hasMore}
    <div class="flex justify-center">
      <Button size="small" variant="ghost" color="secondary" onclick={() => (showMore = !showMore)}>
        <Icon icon={showMore ? mdiChevronUp : mdiChevronDown} size="18" class="me-1" />
        {showMore
          ? $t('show_less')
          : $t('show_more_fields', { values: { count: differingCount - InitialVisibleCount } })}
      </Button>
    </div>
  {/if}
</div>
