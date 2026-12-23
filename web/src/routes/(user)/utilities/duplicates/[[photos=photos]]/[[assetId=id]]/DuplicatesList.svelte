<script lang="ts">
  import AssetSummary from '#lib/components/assets/AssetSummary.svelte';
  import LoadMoreTrigger from '#lib/elements/LoadMoreTrigger.svelte';
  import { keyboardManager } from '#lib/stores/keyboard-manager.svelte.ts';
  import type { DuplicateResponseDto } from '@immich/sdk';
  import { Button, Checkbox, Icon, Text } from '@immich/ui';
  import { mdiCheck, mdiCheckOutline, mdiImageMultipleOutline, mdiMagnifyPlus, mdiTrashCanOutline } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import type { DuplicateReview } from './duplicate-review.svelte.ts';

  interface Props {
    review: DuplicateReview;
    onResolveSelected: () => void;
    onKeepSelected: () => void;
    onStackSelected: () => void;
    onResolve: (group: DuplicateResponseDto) => void;
    onKeep: (group: DuplicateResponseDto) => void;
    onStack: (group: DuplicateResponseDto) => void;
    onOpen: (group: DuplicateResponseDto) => void;
  }

  let { review, onResolveSelected, onKeepSelected, onStackSelected, onResolve, onKeep, onStack, onOpen }: Props =
    $props();

  const PageSize = 50;

  let visibleCount = $state(PageSize);
  let hoveredId = $state<string>();
  let listElement = $state<HTMLElement>();
  let reservedHeight = $state(0);

  const visibleGroups = $derived(review.groups.slice(0, visibleCount));
  const selectedCount = $derived(review.selectedGroups.length);
  const isAllSelected = $derived(selectedCount > 0 && selectedCount === review.groups.length);
  const selectedTrashCount = $derived(
    review.selectedGroups.reduce((sum, group) => sum + review.toResolveGroup(group).trashAssetIds.length, 0),
  );
  const rangePreviewIds = $derived(
    new Set(keyboardManager.shift && hoveredId !== undefined ? review.getRange(hoveredId) : []),
  );

  const isInside = (event: MouseEvent, selector: string) =>
    event.target instanceof Element && event.target.closest(selector) !== null;

  const handleModifierClick = (event: MouseEvent, { duplicateId }: DuplicateResponseDto) => {
    const isRange = event.shiftKey;
    const isSingle = event.ctrlKey || event.metaKey;
    if ((!isRange && !isSingle) || isInside(event, '[data-group-actions]')) {
      return;
    }

    event.stopPropagation();
    event.preventDefault();
    if (isRange) {
      review.toggleRange(duplicateId);
    } else {
      review.toggleSelected(duplicateId);
    }
  };

  const handleRowClick = (event: MouseEvent, { duplicateId }: DuplicateResponseDto) => {
    if (!isInside(event, 'button, [data-group-actions]')) {
      review.toggleSelected(duplicateId);
    }
  };

  const keepRowsUnderPointer = (action: () => void) => {
    reservedHeight = listElement?.offsetHeight ?? 0;
    action();
  };
</script>

<div class="mx-auto mb-16 max-w-6xl [overflow-anchor:none]">
  <div
    class="sticky top-0 z-10 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-light px-4 py-3 shadow-sm"
  >
    <div class="flex items-center gap-3">
      <Checkbox
        id="duplicates-select-all"
        size="small"
        checked={isAllSelected}
        indeterminate={selectedCount > 0 && !isAllSelected}
        onCheckedChange={(checked) => (checked ? review.selectAll() : review.clearSelection())}
        aria-label={$t('select_all')}
      />
      <label for="duplicates-select-all" class="cursor-pointer text-sm">
        {selectedCount > 0 ? $t('selected_count', { values: { count: selectedCount } }) : $t('select_all')}
      </label>
    </div>

    <div class="flex flex-wrap gap-2">
      <Button
        size="small"
        color="danger"
        leadingIcon={mdiTrashCanOutline}
        disabled={selectedTrashCount === 0}
        onclick={onResolveSelected}
      >
        {$t('deduplicate_selected', { values: { count: selectedTrashCount } })}
      </Button>
      <Button
        size="small"
        color="secondary"
        leadingIcon={mdiCheckOutline}
        disabled={selectedCount === 0}
        onclick={onKeepSelected}
      >
        {$t('keep_selected')}
      </Button>
      <Button
        size="small"
        color="primary"
        leadingIcon={mdiImageMultipleOutline}
        disabled={selectedCount === 0}
        onclick={onStackSelected}
      >
        {$t('stack')}
      </Button>
    </div>
  </div>

  <Text size="small" color="muted" class="mb-3">{$t('duplicates_list_description')}</Text>

  <ul
    class="flex flex-col gap-3"
    style:min-height="{reservedHeight}px"
    bind:this={listElement}
    onpointerleave={() => {
      hoveredId = undefined;
      reservedHeight = 0;
    }}
  >
    {#each visibleGroups as group (group.duplicateId)}
      {const isSelected = $derived(review.isSelected(group.duplicateId))}
      {const keepIds = $derived(review.getKeepAssetIds(group))}
      {const trashCount = $derived(review.toResolveGroup(group).trashAssetIds.length)}
      <li data-testid="duplicate-group">
        <div
          role="presentation"
          class="flex cursor-pointer items-center gap-5 rounded-2xl border px-5 py-4 transition-colors select-none {isSelected
            ? 'border-primary bg-primary/10'
            : rangePreviewIds.has(group.duplicateId)
              ? 'border-primary/50 bg-primary/5'
              : 'hover:bg-subtle'}"
          onclickcapture={(event) => handleModifierClick(event, group)}
          onclick={(event) => handleRowClick(event, group)}
          onpointerenter={() => (hoveredId = group.duplicateId)}
        >
          <Checkbox
            id="duplicate-group-{group.duplicateId}"
            size="small"
            class="shrink-0"
            checked={isSelected}
            onCheckedChange={() => review.toggleSelected(group.duplicateId)}
            aria-label={$t('select')}
          />

          <div class="flex h-66 min-w-0 flex-1 gap-4 overflow-x-auto overflow-y-hidden p-1">
            {#each group.assets as asset (asset.id)}
              {const isKept = $derived(keepIds.includes(asset.id))}
              <button
                type="button"
                class="flex shrink-0 cursor-pointer flex-col rounded-xl text-start"
                aria-pressed={isKept}
                aria-label={$t('keep')}
                title={asset.originalPath}
                onclick={() => review.toggleKeep(group, asset.id)}
              >
                <AssetSummary {asset} imageClass={isKept ? 'ring-2 ring-green-500' : 'opacity-50 ring-2 ring-red-400'}>
                  {#snippet badge()}
                    <span
                      class="absolute inset-e-2 bottom-2 flex size-7 items-center justify-center rounded-full text-black shadow-sm {isKept
                        ? 'bg-green-400'
                        : 'bg-red-300'}"
                      title={isKept ? $t('keep') : $t('to_trash')}
                    >
                      <Icon icon={isKept ? mdiCheck : mdiTrashCanOutline} size="18" />
                    </span>
                  {/snippet}
                </AssetSummary>
              </button>
            {/each}
          </div>

          <div class="flex shrink-0 cursor-default flex-col gap-2 md:w-44" data-group-actions>
            <Button
              size="small"
              color="danger"
              fullWidth
              leadingIcon={mdiTrashCanOutline}
              disabled={trashCount === 0}
              aria-label={$t('trash_count', { values: { count: trashCount } })}
              onclick={() => keepRowsUnderPointer(() => onResolve(group))}
            >
              <span class="hidden md:inline">{$t('trash_count', { values: { count: trashCount } })}</span>
            </Button>
            <Button
              size="small"
              color="secondary"
              fullWidth
              leadingIcon={mdiCheckOutline}
              aria-label={$t('keep_selected')}
              onclick={() => keepRowsUnderPointer(() => onKeep(group))}
            >
              <span class="hidden md:inline">{$t('keep_selected')}</span>
            </Button>
            <Button
              size="small"
              color="primary"
              fullWidth
              leadingIcon={mdiImageMultipleOutline}
              aria-label={$t('stack')}
              onclick={() => keepRowsUnderPointer(() => onStack(group))}
            >
              <span class="hidden md:inline">{$t('stack')}</span>
            </Button>
            <Button
              size="small"
              variant="ghost"
              color="secondary"
              fullWidth
              leadingIcon={mdiMagnifyPlus}
              aria-label={$t('view')}
              onclick={() => onOpen(group)}
            >
              <span class="hidden md:inline">{$t('view')}</span>
            </Button>
          </div>
        </div>
      </li>
    {/each}
  </ul>

  {#if visibleCount < review.groups.length}
    {#key visibleCount}
      <LoadMoreTrigger onVisible={() => (visibleCount += PageSize)} />
    {/key}
  {/if}
</div>
