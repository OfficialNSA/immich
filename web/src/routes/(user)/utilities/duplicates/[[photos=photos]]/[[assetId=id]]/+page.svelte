<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { languageManager } from '#lib/managers/language-manager.svelte.ts';
  import ShortcutsModal from '#lib/modals/ShortcutsModal.svelte';
  import { updateAssetsMutation } from '#lib/queries/asset.query.ts';
  import { createPreloadedQuery, executeMutation, type ConfirmOptions } from '#lib/queries/client.ts';
  import { getUserConfigQuery } from '#lib/queries/config-user.query.ts';
  import {
    deleteDuplicatesMutation,
    getAssetDuplicatesQuery,
    removeDuplicateGroups,
    resolveDuplicatesMutation,
    restoreDuplicatesMutation,
  } from '#lib/queries/duplicate.query.ts';
  import { createStackMutation, deleteStacksMutation } from '#lib/queries/stack.query.ts';
  import { Route } from '#lib/route.ts';
  import { locale } from '#lib/stores/preferences.store.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import type { DuplicateResolveGroupDto, DuplicateResponseDto, DuplicateRestoreGroupDto } from '@immich/sdk';
  import { Button, HStack, IconButton, Text, modalManager, shortcuts, toastManager } from '@immich/ui';
  import {
    mdiCheckOutline,
    mdiChevronLeft,
    mdiChevronRight,
    mdiCompare,
    mdiFormatListChecks,
    mdiKeyboard,
    mdiPageFirst,
    mdiPageLast,
    mdiTrashCanOutline,
    mdiUndo,
  } from '@mdi/js';
  import { onDestroy } from 'svelte';
  import { t } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type { PageData } from './$types';
  import DuplicateAssetViewer from './DuplicateAssetViewer.svelte';
  import DuplicateDetailModal from './DuplicateDetailModal.svelte';
  import DuplicatePreload from './DuplicatePreload.svelte';
  import DuplicatesCompareControl from './DuplicatesCompareControl.svelte';
  import DuplicatesList from './DuplicatesList.svelte';
  import { DuplicateReview, type DuplicateActionResult, type DuplicateStackGroup } from './duplicate-review.svelte.ts';
  import { toPressShortcut } from './duplicate-shortcut.ts';

  const queries = {
    config: createPreloadedQuery(getUserConfigQuery),
    duplicates: createPreloadedQuery(getAssetDuplicatesQuery),
  };
  const config = $derived(queries.config.data);
  const review = new DuplicateReview(() => queries.duplicates.data);
  const duplicates = $derived(review.groups);

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();

  interface Shortcuts {
    general: ExplainedShortcut[];
    actions: ExplainedShortcut[];
  }
  interface ExplainedShortcut {
    key: string[];
    action: string;
    info?: string;
  }

  const isSmartSearchEnabled = $derived(config.machineLearning.clip.enabled);

  const compareShortcuts: Shortcuts = $derived({
    general: [],
    actions: [
      { key: ['a'], action: $t('trash_all') },
      { key: ['s'], action: $t('keep_all') },
      { key: ['d'], action: $t('stack_duplicates') },
      { key: ['q'], action: $t('open_preselected_photo') },
      ...(isSmartSearchEnabled ? [{ key: ['w'], action: $t('view_similar_photos') }] : []),
      { key: ['e'], action: $t('undo_last') },
    ],
  });

  let showMore = $state(false);

  const correctDuplicatesIndex = (index: number) => {
    return Math.max(0, Math.min(index, duplicates.length - 1));
  };

  let duplicatesIndex = $derived(
    (() => {
      const indexParam = page.url.searchParams.get('index') ?? '0';
      const parsedIndex = Math.trunc(Number(indexParam));
      return correctDuplicatesIndex(Number.isNaN(parsedIndex) ? 0 : parsedIndex);
    })(),
  );

  const hasDuplicates = $derived(duplicates.length > 0);
  const isListView = $derived(page.url.searchParams.get('view') === 'list');

  const PreloadedGroupCount = 3;
  const upcomingGroups = $derived(duplicates.slice(duplicatesIndex + 1, duplicatesIndex + 1 + PreloadedGroupCount));

  let isConfirming = $state(false);
  let openedGroupId = $state<string>();
  const openedGroup = $derived(
    isListView ? duplicates.find(({ duplicateId }) => duplicateId === openedGroupId) : undefined,
  );
  const viewedAssets = $derived(
    duplicates.find(({ assets }) => assets.some(({ id }) => id === assetViewerManager.asset?.id))?.assets ?? [],
  );

  let isDestroyed = false;

  onDestroy(() => {
    isDestroyed = true;
    assetViewerManager.showAssetViewer(false);
  });

  const deletedNotification = (trashedCount: number) => {
    if (!trashedCount) {
      return;
    }

    const message = config.trash.enabled
      ? $t('assets_moved_to_trash_count', { values: { count: trashedCount } })
      : $t('permanently_deleted_assets_count', { values: { count: trashedCount } });
    toastManager.primary(message);
  };

  const countTrashed = (groups: DuplicateResolveGroupDto[]) =>
    groups.reduce((sum, { trashAssetIds }) => sum + trashAssetIds.length, 0);

  const restoreGroups = async (groups: DuplicateRestoreGroupDto[]) => {
    let isRestored = false;
    await executeMutation(restoreDuplicatesMutation, [{ duplicateRestoreDto: { groups } }], {
      onSuccess: () => {
        isRestored = true;
      },
    });
    return isRestored;
  };

  const unstack = async (ids: string[]) => {
    let isUnstacked = false;
    await executeMutation(deleteStacksMutation, [{ bulkIdsDto: { ids } }], {
      onSuccess: () => {
        isUnstacked = true;
      },
    });
    return isUnstacked;
  };

  const resolveGroups = async (groups: DuplicateResolveGroupDto[]): Promise<DuplicateActionResult> => {
    const results = await executeMutation(resolveDuplicatesMutation, [{ duplicateResolveDto: { groups } }]);
    const failure = results?.find(({ success }) => !success);
    if (failure) {
      handleError(new Error(failure.errorMessage ?? failure.error), $t('errors.unable_to_resolve_duplicate'));
    }

    const resolved = new Map(results?.filter(({ success }) => success).map(({ id, keptAsset }) => [id, keptAsset]));
    const resolvedGroups = groups.filter(({ duplicateId }) => resolved.has(duplicateId));
    const ids = resolvedGroups.map(({ duplicateId }) => duplicateId);
    const isPermanent = !config.trash.enabled && countTrashed(resolvedGroups) > 0;
    if (ids.length === 0 || isPermanent) {
      return { ids };
    }

    const restorableGroups = resolvedGroups.map(({ duplicateId, keepAssetIds, trashAssetIds }) => ({
      duplicateId,
      assetIds: [...keepAssetIds, ...trashAssetIds],
      keptAsset: resolved.get(duplicateId),
    }));
    return { ids, undo: () => restoreGroups(restorableGroups) };
  };

  const keepGroupsMutation = () => deleteDuplicatesMutation({ error: { toast: 'errors.unable_to_resolve_duplicate' } });

  const keepGroups = async (
    groups: DuplicateResponseDto[],
    mutation = keepGroupsMutation,
  ): Promise<DuplicateActionResult> => {
    const ids = groups.map(({ duplicateId }) => duplicateId);
    let isKept = false;
    await executeMutation(mutation, [{ bulkIdsDto: { ids } }], {
      onSuccess: () => {
        isKept = true;
      },
    });
    if (!isKept) {
      return { ids: [] };
    }

    const restorableGroups = groups.map(({ duplicateId, assets }) => ({
      duplicateId,
      assetIds: assets.map(({ id }) => id),
    }));
    return { ids, undo: () => restoreGroups(restorableGroups) };
  };

  const stackGroups = async (groups: DuplicateStackGroup[]): Promise<DuplicateActionResult> => {
    const stackedGroups: DuplicateStackGroup[] = [];
    const stackIds: string[] = [];
    for (const group of groups) {
      const stack = await executeMutation(createStackMutation, [{ stackCreateDto: { assetIds: group.assetIds } }]);
      if (!stack) {
        continue;
      }

      stackedGroups.push(group);
      stackIds.push(stack.id);
    }
    if (stackedGroups.length === 0) {
      return { ids: [] };
    }

    const ids = stackedGroups.map(({ duplicateId }) => duplicateId);
    let isUpdated = false;
    await executeMutation(
      () => updateAssetsMutation({ error: { toast: 'errors.unable_to_resolve_duplicate' } }),
      [{ assetBulkUpdateDto: { ids: stackedGroups.flatMap(({ assetIds }) => assetIds), duplicateId: null } }],
      {
        onSuccess: () => {
          isUpdated = true;
          removeDuplicateGroups(ids);
        },
      },
    );
    if (!isUpdated) {
      return { ids: [] };
    }

    return { ids, undo: async () => (await restoreGroups(stackedGroups)) && (await unstack(stackIds)) };
  };

  const processGroups = async (
    ids: string[],
    action: () => Promise<DuplicateActionResult>,
    confirm?: ConfirmOptions,
  ) => {
    if (confirm) {
      isConfirming = true;
      const isConfirmed = await modalManager.showDialog(confirm);
      isConfirming = false;
      if (!isConfirmed) {
        return;
      }
    }

    openedGroupId = undefined;
    await review.process(ids, action);
  };

  const processResolvedGroups = (groups: DuplicateResolveGroupDto[], confirm: ConfirmOptions) =>
    processGroups(
      groups.map(({ duplicateId }) => duplicateId),
      async () => {
        const result = await resolveGroups(groups);
        const resolvedIds = new Set(result.ids);
        deletedNotification(countTrashed(groups.filter(({ duplicateId }) => resolvedIds.has(duplicateId))));
        return result;
      },
      confirm,
    );

  const processResolvedGroup = (resolveGroup: DuplicateResolveGroupDto) => {
    const isPermanent = resolveGroup.trashAssetIds.length > 0 && !config.trash.enabled;

    return processGroups(
      [resolveGroup.duplicateId],
      () => resolveGroups([resolveGroup]),
      isPermanent ? { prompt: $t('delete_duplicates_confirmation'), confirmText: $t('permanently_delete') } : undefined,
    );
  };

  const handleResolve = (group: DuplicateResponseDto) => processResolvedGroup(review.toResolveGroup(group));

  const handleTrashAll = ({ duplicateId, assets }: DuplicateResponseDto) =>
    processResolvedGroup({ duplicateId, keepAssetIds: [], trashAssetIds: assets.map(({ id }) => id) });

  const handleKeep = (group: DuplicateResponseDto) => processGroups([group.duplicateId], () => keepGroups([group]));

  const handleStack = (group: DuplicateResponseDto) =>
    processGroups([group.duplicateId], () => stackGroups([review.toStackGroup(group)]));

  const handleViewSimilar = (group: DuplicateResponseDto) => {
    const [preselectedAssetId] = review.toStackGroup(group).assetIds;
    return goto(Route.search({ queryAssetId: preselectedAssetId }));
  };

  const handleDeduplicateAll = () => {
    const groups = duplicates.map((group) => review.toResolveGroup(group));
    const values = { count: countTrashed(groups) };

    return processResolvedGroups(
      groups,
      config.trash.enabled
        ? { prompt: $t('bulk_trash_duplicates_confirmation', { values }), confirmText: $t('confirm') }
        : { prompt: $t('bulk_delete_duplicates_confirmation', { values }), confirmText: $t('permanently_delete') },
    );
  };

  const handleKeepAll = () => {
    const groups = duplicates;
    const ids = groups.map(({ duplicateId }) => duplicateId);
    return processGroups(ids, () => keepGroups(groups, deleteDuplicatesMutation), {
      prompt: $t('bulk_keep_duplicates_confirmation', { values: { count: ids.length } }),
      confirmText: $t('confirm'),
    });
  };

  const handleResolveSelected = () => {
    const groups = review.selectedGroups.map((group) => review.toResolveGroup(group));
    const values = { count: countTrashed(groups), groups: groups.length };

    return processResolvedGroups(
      groups,
      config.trash.enabled
        ? { prompt: $t('bulk_trash_selected_duplicates_confirmation', { values }), confirmText: $t('confirm') }
        : {
            prompt: $t('bulk_delete_selected_duplicates_confirmation', { values }),
            confirmText: $t('permanently_delete'),
          },
    );
  };

  const handleKeepSelected = () => {
    const groups = review.selectedGroups;
    const ids = groups.map(({ duplicateId }) => duplicateId);
    return processGroups(ids, () => keepGroups(groups), {
      prompt: $t('bulk_keep_selected_duplicates_confirmation', { values: { count: ids.length } }),
      confirmText: $t('confirm'),
    });
  };

  const handleStackSelected = () => {
    const groups = review.selectedGroups.map((group) => review.toStackGroup(group));
    return processGroups(
      groups.map(({ duplicateId }) => duplicateId),
      () => stackGroups(groups),
    );
  };

  const handleUndo = async () => {
    const restoredId = await review.undo();
    if (!restoredId || isListView || isDestroyed) {
      return;
    }

    const index = duplicates.findIndex(({ duplicateId }) => duplicateId === restoredId);
    if (index !== -1 && index !== duplicatesIndex) {
      await goto(Route.duplicatesUtility({ index }));
    }
  };

  const toggleView = () =>
    goto(isListView ? Route.duplicatesUtility({ index: duplicatesIndex }) : Route.duplicatesUtility({ view: 'list' }));

  const getIndexLink = (index: number) => Route.duplicatesUtility({ index: correctDuplicatesIndex(index) });

  let firstHref = $derived(getIndexLink(0));
  let previousHref = $derived(getIndexLink(Math.max(duplicatesIndex - 1, 0)));
  let nextHref = $derived(getIndexLink(Math.min(duplicatesIndex + 1, duplicates.length - 1)));
  let lastHref = $derived(getIndexLink(duplicates.length - 1));

  const areShortcutsEnabled = $derived(
    !assetViewerManager.isViewing && !isConfirming && !review.isUndoing && (isListView || !modalManager.isOpen()),
  );
  const undoShortcuts = $derived(areShortcutsEnabled ? [toPressShortcut('e', () => void handleUndo())] : []);
</script>

<svelte:window {@attach shortcuts(undoShortcuts)} />

<UserPageLayout title={data.meta.title + ` (${duplicates.length.toLocaleString($locale)})`} scrollbar={true}>
  {#snippet buttons()}
    <HStack gap={0}>
      <Button
        leadingIcon={mdiUndo}
        onclick={() => handleUndo()}
        disabled={!review.canUndo}
        loading={review.isUndoing}
        size="small"
        variant="ghost"
        color="secondary"
        title="{$t('undo_last')} (E)"
        aria-label={$t('undo_last')}
      >
        <Text class="hidden md:block">{$t('undo_last')}</Text>
      </Button>
      <Button
        leadingIcon={isListView ? mdiCompare : mdiFormatListChecks}
        onclick={() => toggleView()}
        disabled={!hasDuplicates}
        size="small"
        variant="ghost"
        color="secondary"
      >
        <Text class="hidden md:block">{isListView ? $t('duplicates_view_compare') : $t('duplicates_view_list')}</Text>
      </Button>
      <Button
        leadingIcon={mdiTrashCanOutline}
        onclick={() => handleDeduplicateAll()}
        disabled={!hasDuplicates}
        size="small"
        variant="ghost"
        color="secondary"
      >
        <Text class="hidden md:block">{$t('deduplicate_all')}</Text>
      </Button>
      <Button
        leadingIcon={mdiCheckOutline}
        onclick={() => handleKeepAll()}
        disabled={!hasDuplicates}
        size="small"
        variant="ghost"
        color="secondary"
      >
        <Text class="hidden md:block">{$t('keep_all')}</Text>
      </Button>
      {#if !isListView}
        <IconButton
          shape="round"
          variant="ghost"
          color="secondary"
          icon={mdiKeyboard}
          title={$t('show_keyboard_shortcuts')}
          onclick={() => modalManager.show(ShortcutsModal, { shortcuts: compareShortcuts })}
          aria-label={$t('show_keyboard_shortcuts')}
        />
      {/if}
    </HStack>
  {/snippet}

  <div>
    {#if duplicates && duplicates.length > 0}
      <Text size="small" color="muted" class="mb-4">
        {$t('duplicates_description')}
      </Text>

      {#if isListView}
        <DuplicatesList
          {review}
          onResolveSelected={handleResolveSelected}
          onKeepSelected={handleKeepSelected}
          onStackSelected={handleStackSelected}
          onResolve={handleResolve}
          onKeep={handleKeep}
          onStack={handleStack}
          onOpen={({ duplicateId }) => (openedGroupId = duplicateId)}
        />
      {:else}
        {#key duplicates[duplicatesIndex].duplicateId}
          <DuplicatesCompareControl
            group={duplicates[duplicatesIndex]}
            {review}
            bind:showMore
            {areShortcutsEnabled}
            onResolve={() => handleResolve(duplicates[duplicatesIndex])}
            onTrashAll={() => handleTrashAll(duplicates[duplicatesIndex])}
            onKeepAll={() => handleKeep(duplicates[duplicatesIndex])}
            onStack={() => handleStack(duplicates[duplicatesIndex])}
            onViewSimilar={isSmartSearchEnabled ? () => handleViewSimilar(duplicates[duplicatesIndex]) : undefined}
          />
          <div class="mx-auto mb-16 max-w-5xl">
            <div class="mb-4 flex w-full place-content-center place-items-center items-center justify-between sm:px-6">
              <div class="flex text-xs text-black">
                <Button
                  size="small"
                  leadingIcon={languageManager.rtl ? mdiPageLast : mdiPageFirst}
                  class="flex place-items-center gap-2 rounded-s-full px-2 sm:px-4"
                  href={firstHref}
                  disabled={duplicatesIndex === 0}
                >
                  {$t('first')}
                </Button>
                <Button
                  size="small"
                  leadingIcon={languageManager.rtl ? mdiChevronRight : mdiChevronLeft}
                  class="flex place-items-center gap-2 rounded-e-full px-2 sm:px-4"
                  href={previousHref}
                  disabled={duplicatesIndex === 0}
                >
                  {$t('previous')}
                </Button>
              </div>
              <p class="rounded-lg border px-3 py-1 text-xs md:px-6 md:text-sm dark:bg-subtle">
                {duplicatesIndex + 1} / {duplicates.length.toLocaleString($locale)}
              </p>
              <div class="flex text-xs text-black">
                <Button
                  size="small"
                  trailingIcon={languageManager.rtl ? mdiChevronLeft : mdiChevronRight}
                  class="flex place-items-center gap-2 rounded-s-full px-2 sm:px-4"
                  href={nextHref}
                  disabled={duplicatesIndex === duplicates.length - 1}
                >
                  {$t('next')}
                </Button>
                <Button
                  size="small"
                  trailingIcon={languageManager.rtl ? mdiPageFirst : mdiPageLast}
                  class="flex place-items-center gap-2 rounded-e-full px-2 sm:px-4"
                  href={lastHref}
                  disabled={duplicatesIndex === duplicates.length - 1}
                >
                  {$t('last')}
                </Button>
              </div>
            </div>
          </div>
        {/key}
        <DuplicatePreload groups={upcomingGroups} />
      {/if}
    {:else}
      <p class="flex place-content-center place-items-center text-center text-lg dark:text-white">
        {$t('no_duplicates_found')}
      </p>
    {/if}
  </div>
</UserPageLayout>

{#if assetViewerManager.isViewing}
  <DuplicateAssetViewer assets={viewedAssets} />
{:else if openedGroup && !page.params.assetId}
  <DuplicateDetailModal
    group={openedGroup}
    {review}
    bind:showMore
    {areShortcutsEnabled}
    onResolve={() => handleResolve(openedGroup)}
    onTrashAll={() => handleTrashAll(openedGroup)}
    onKeepAll={() => handleKeep(openedGroup)}
    onStack={() => handleStack(openedGroup)}
    onViewSimilar={isSmartSearchEnabled ? () => handleViewSimilar(openedGroup) : undefined}
    onClose={() => (openedGroupId = undefined)}
  />
{/if}
