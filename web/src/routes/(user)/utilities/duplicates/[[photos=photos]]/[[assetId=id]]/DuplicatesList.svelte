<script lang="ts">
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { getAssetResolution, getFileSize } from '#lib/utils/asset-utils.ts';
  import { getAltText } from '#lib/utils/thumbnail-util.ts';
  import { toTimelineAsset } from '#lib/utils/timeline-util.ts';
  import type { DuplicateResolveGroupDto, DuplicateResponseDto } from '@immich/sdk';
  import { Button, Checkbox, Icon, IconButton, Text } from '@immich/ui';
  import { mdiCheck, mdiCheckOutline, mdiImageMultipleOutline, mdiMagnifyPlus, mdiTrashCanOutline } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import type { Attachment } from 'svelte/attachments';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';

  interface DuplicateStackGroup {
    duplicateId: string;
    assetIds: string[];
  }

  interface Props {
    duplicates: DuplicateResponseDto[];
    onResolve: (groups: DuplicateResolveGroupDto[]) => Promise<string[]>;
    onKeep: (duplicateIds: string[]) => Promise<string[]>;
    onStack: (groups: DuplicateStackGroup[]) => Promise<string[]>;
    onOpen: (index: number) => void;
  }

  let { duplicates, onResolve, onKeep, onStack, onOpen }: Props = $props();

  const PageSize = 50;

  const selectedIds = new SvelteSet<string>();
  const keepOverrides = new SvelteMap<string, string[]>();
  let visibleCount = $state(PageSize);
  let lastToggledIndex = $state<number>();
  let isShiftPressed = false;
  let isBusy = $state(false);

  const selectedGroups = $derived(duplicates.filter(({ duplicateId }) => selectedIds.has(duplicateId)));
  const isAllSelected = $derived(duplicates.length > 0 && selectedGroups.length === duplicates.length);
  const visibleGroups = $derived(duplicates.slice(0, visibleCount));

  const getKeepIds = (group: DuplicateResponseDto) =>
    keepOverrides.get(group.duplicateId) ??
    (group.suggestedKeepAssetIds.length > 0
      ? group.suggestedKeepAssetIds
      : group.assets.slice(0, 1).map(({ id }) => id));

  const toResolveGroup = (group: DuplicateResponseDto): DuplicateResolveGroupDto => {
    const keepAssetIds = getKeepIds(group);
    return {
      duplicateId: group.duplicateId,
      keepAssetIds,
      trashAssetIds: group.assets.map(({ id }) => id).filter((id) => !keepAssetIds.includes(id)),
    };
  };

  const toStackGroup = (group: DuplicateResponseDto): DuplicateStackGroup => {
    const keepIds = getKeepIds(group);
    const assetIds = group.assets.map(({ id }) => id);
    return {
      duplicateId: group.duplicateId,
      assetIds: [...assetIds.filter((id) => keepIds.includes(id)), ...assetIds.filter((id) => !keepIds.includes(id))],
    };
  };

  const selectedTrashCount = $derived(
    selectedGroups.reduce((sum, group) => sum + toResolveGroup(group).trashAssetIds.length, 0),
  );

  const toggleKeep = (group: DuplicateResponseDto, assetId: string) => {
    const keepIds = getKeepIds(group);
    keepOverrides.set(
      group.duplicateId,
      keepIds.includes(assetId) ? keepIds.filter((id) => id !== assetId) : [...keepIds, assetId],
    );
  };

  const setSelected = (duplicateId: string, isSelected: boolean) => {
    if (isSelected) {
      selectedIds.add(duplicateId);
    } else {
      selectedIds.delete(duplicateId);
    }
  };

  const handleSelect = (index: number, isSelected: boolean) => {
    if (isShiftPressed && lastToggledIndex !== undefined) {
      const [start, end] = [Math.min(lastToggledIndex, index), Math.max(lastToggledIndex, index)];
      for (const { duplicateId } of duplicates.slice(start, end + 1)) {
        setSelected(duplicateId, isSelected);
      }
    } else {
      setSelected(duplicates[index].duplicateId, isSelected);
    }
    lastToggledIndex = index;
  };

  const handleSelectAll = (isSelected: boolean) => {
    selectedIds.clear();
    if (isSelected) {
      for (const { duplicateId } of duplicates) {
        selectedIds.add(duplicateId);
      }
    }
    lastToggledIndex = undefined;
  };

  const forgetProcessed = (processedIds: string[]) => {
    for (const id of processedIds) {
      selectedIds.delete(id);
      keepOverrides.delete(id);
    }
    lastToggledIndex = undefined;
  };

  const runBulkAction = async (action: () => Promise<string[]>) => {
    isBusy = true;
    try {
      forgetProcessed(await action());
    } finally {
      isBusy = false;
    }
  };

  const handleResolveSelected = () =>
    runBulkAction(() => onResolve(selectedGroups.map((group) => toResolveGroup(group))));
  const handleKeepSelected = () => runBulkAction(() => onKeep(selectedGroups.map(({ duplicateId }) => duplicateId)));

  const handleStackSelected = () => runBulkAction(() => onStack(selectedGroups.map((group) => toStackGroup(group))));

  const rememberShiftKey = (event: MouseEvent) => {
    isShiftPressed = event.shiftKey;
  };

  const handleRowClick = (event: MouseEvent, index: number) => {
    if (event.target instanceof Element && event.target.closest('button')) {
      return;
    }
    rememberShiftKey(event);
    handleSelect(index, !selectedIds.has(duplicates[index].duplicateId));
  };

  const loadMoreWhenVisible: Attachment<HTMLElement> = (element) => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        visibleCount += PageSize;
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  };
</script>

<div class="mx-auto mb-16 max-w-6xl">
  <div
    class="sticky top-0 z-10 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-light px-4 py-3 shadow-sm"
  >
    <div class="flex items-center gap-3">
      <Checkbox
        id="duplicates-select-all"
        size="small"
        checked={isAllSelected}
        indeterminate={selectedGroups.length > 0 && !isAllSelected}
        onCheckedChange={(checked) => handleSelectAll(checked)}
        aria-label={$t('select_all')}
      />
      <label for="duplicates-select-all" class="cursor-pointer text-sm">
        {selectedGroups.length > 0
          ? $t('selected_count', { values: { count: selectedGroups.length } })
          : $t('select_all')}
      </label>
    </div>

    <div class="flex flex-wrap gap-2">
      <Button
        size="small"
        color="danger"
        leadingIcon={mdiTrashCanOutline}
        disabled={selectedGroups.length === 0 || isBusy}
        onclick={handleResolveSelected}
      >
        {$t('deduplicate_selected', { values: { count: selectedTrashCount } })}
      </Button>
      <Button
        size="small"
        color="secondary"
        leadingIcon={mdiCheckOutline}
        disabled={selectedGroups.length === 0 || isBusy}
        onclick={handleKeepSelected}
      >
        {$t('keep_selected')}
      </Button>
      <Button
        size="small"
        color="primary"
        leadingIcon={mdiImageMultipleOutline}
        disabled={selectedGroups.length === 0 || isBusy}
        onclick={handleStackSelected}
      >
        {$t('stack')}
      </Button>
    </div>
  </div>

  <Text size="small" color="muted" class="mb-3">{$t('duplicates_list_description')}</Text>

  <ul class="flex flex-col gap-3">
    {#each visibleGroups as group, index (group.duplicateId)}
      {const isSelected = $derived(selectedIds.has(group.duplicateId))}
      {const keepIds = $derived(getKeepIds(group))}
      <li data-testid="duplicate-group">
        <div
          role="presentation"
          class="flex cursor-pointer items-center gap-5 rounded-2xl border px-5 py-4 transition-colors select-none {isSelected
            ? 'border-primary bg-primary/10'
            : 'hover:bg-subtle'}"
          onclick={(event) => handleRowClick(event, index)}
        >
          <div class="shrink-0" onclickcapture={rememberShiftKey}>
            <Checkbox
              id="duplicate-group-{group.duplicateId}"
              size="small"
              checked={isSelected}
              onCheckedChange={(checked) => handleSelect(index, checked)}
              aria-label={$t('select')}
            />
          </div>

          <div class="flex min-w-0 flex-1 gap-4 overflow-x-auto p-1">
            {#each group.assets as asset (asset.id)}
              {const isKept = $derived(keepIds.includes(asset.id))}
              <button
                type="button"
                class="flex w-44 shrink-0 cursor-pointer flex-col gap-2 rounded-xl text-start"
                aria-pressed={isKept}
                aria-label={$t('keep')}
                title={asset.originalFileName}
                onclick={() => toggleKeep(group, asset.id)}
              >
                <span
                  class="relative block h-32 w-44 overflow-hidden rounded-xl bg-gray-200 ring-2 transition dark:bg-gray-900 {isKept
                    ? 'ring-green-500'
                    : 'opacity-50 ring-red-400'}"
                >
                  <img
                    src={getAssetMediaUrl({ id: asset.id })}
                    alt={$getAltText(toTimelineAsset(asset))}
                    loading="lazy"
                    draggable="false"
                    class="size-full object-contain"
                  />
                  <span
                    class="absolute inset-e-2 bottom-2 flex size-7 items-center justify-center rounded-full text-black shadow-sm {isKept
                      ? 'bg-green-400'
                      : 'bg-red-300'}"
                    title={isKept ? $t('keep') : $t('to_trash')}
                  >
                    <Icon icon={isKept ? mdiCheck : mdiTrashCanOutline} size="18" />
                  </span>
                </span>
                <span class="flex flex-col gap-0.5 px-0.5 text-xs/tight">
                  <span class="truncate font-medium">{asset.originalFileName}</span>
                  <span class="truncate text-gray-500 dark:text-gray-400">{getFileSize(asset)}</span>
                  <span class="truncate text-gray-500 dark:text-gray-400">
                    {getAssetResolution(asset) || $t('unknown')}
                  </span>
                </span>
              </button>
            {/each}
          </div>

          <IconButton
            shape="round"
            variant="ghost"
            color="secondary"
            icon={mdiMagnifyPlus}
            title={$t('view')}
            aria-label={$t('view')}
            onclick={() => onOpen(index)}
          />
        </div>
      </li>
    {/each}
  </ul>

  {#if visibleCount < duplicates.length}
    {#key visibleCount}
      <div class="h-8" {@attach loadMoreWhenVisible}></div>
    {/key}
  {/if}
</div>
