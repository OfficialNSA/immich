<script lang="ts">
  import AssetLayout from '#lib/components/timeline/AssetLayout.svelte';
  import type { VirtualScrollManager } from '#lib/managers/VirtualScrollManager/VirtualScrollManager.svelte.ts';
  import type { AssetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import {
    BLOCK_DAY_LINE,
    BLOCK_MONTH_LINE,
  } from '#lib/managers/timeline-manager/internal/block-layout-support.svelte.ts';
  import { MONTH_TITLE_HEIGHT } from '#lib/managers/timeline-manager/internal/layout-support.svelte.ts';
  import { TimelineDay } from '#lib/managers/timeline-manager/timeline-day.svelte.ts';
  import type { TimelineMonth } from '#lib/managers/timeline-manager/timeline-month.svelte.ts';
  import type { TimelineAsset } from '#lib/managers/timeline-manager/types.ts';
  import { assetsSnapshot, filterIsInOrNearViewport } from '#lib/managers/timeline-manager/utils.svelte.ts';
  import { uploadAssetsStore } from '#lib/stores/upload.ts';
  import type { CommonPosition } from '#lib/utils/layout-utils.ts';
  import { fromTimelinePlainDate, getDateLocaleString } from '#lib/utils/timeline-util.ts';
  import { Icon } from '@immich/ui';
  import { mdiCheckCircle, mdiCircleOutline } from '@mdi/js';
  import type { Snippet } from 'svelte';

  type Props = {
    thumbnail: Snippet<
      [
        {
          asset: TimelineAsset;
          position: CommonPosition;
          timelineDay: TimelineDay;
          groupIndex: number;
        },
      ]
    >;
    customThumbnailLayout?: Snippet<[TimelineAsset]>;
    singleSelect: boolean;
    assetInteraction: AssetMultiSelectManager;
    timelineMonth: TimelineMonth;
    manager: VirtualScrollManager;
    onTimelineDaySelect: (timelineDay: TimelineDay, assets: TimelineAsset[]) => void;
  };
  let {
    thumbnail: thumbnailWithGroup,
    customThumbnailLayout,
    singleSelect,
    assetInteraction,
    timelineMonth,
    manager,
    onTimelineDaySelect,
  }: Props = $props();

  let { isUploading } = uploadAssetsStore;
  let hoveredTimelineDay = $state<string | null>(null);

  const isBlockLayout = $derived(timelineMonth.timelineManager.blockLayout);

  const transitionDuration = $derived(timelineMonth.timelineManager.suspendTransitions && !$isUploading ? 0 : 150);

  const getTimelineDayFullDate = (timelineDay: TimelineDay): string => {
    const { month, year } = timelineDay.timelineMonth.yearMonth;
    const date = fromTimelinePlainDate({
      year,
      month,
      day: timelineDay.day,
    });
    return getDateLocaleString(date);
  };
</script>

{#if isBlockLayout && timelineMonth.blockLabel}
  <div
    class="absolute flex items-end truncate pb-1 text-sm font-medium text-immich-fg first-letter:capitalize dark:text-immich-dark-fg"
    style:top={timelineMonth.blockLabel.top + 'px'}
    style:inset-inline-start={timelineMonth.blockLabel.left + 'px'}
    style:max-width={Math.max(timelineMonth.blockLabel.width, 80) + 'px'}
    style:height={BLOCK_MONTH_LINE + 'px'}
  >
    {timelineMonth.title}
  </div>
{:else if !isBlockLayout}
  <div
    class="flex items-end text-base font-medium text-immich-fg first-letter:capitalize md:text-lg dark:text-immich-dark-fg"
    style:height={MONTH_TITLE_HEIGHT + 'px'}
  >
    {timelineMonth.title}
  </div>
{/if}

{#each filterIsInOrNearViewport(timelineMonth.timelineDays) as timelineDay, groupIndex (timelineDay.day)}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <section
    class={[
      { 'transition-all': !timelineMonth.timelineManager.suspendTransitions },
      { 'pointer-events-none block-day': isBlockLayout },
    ]}
    style:transition-delay={timelineMonth.timelineManager.suspendTransitions ? undefined : `${transitionDuration}ms`}
    data-testid="timeline-day"
    style:position="absolute"
    style:inset-inline-start={timelineDay.start + 'px'}
    style:top={timelineDay.top + 'px'}
    onmouseenter={() => (hoveredTimelineDay = timelineDay.groupTitle)}
    onmouseleave={() => (hoveredTimelineDay = null)}
  >
    <!-- Day title -->
    <div
      class={isBlockLayout
        ? 'pointer-events-auto absolute flex place-items-center text-xs font-medium text-immich-fg dark:text-immich-dark-fg'
        : 'flex h-6 place-items-center pt-7 pb-5 text-xs font-medium text-immich-fg max-md:pt-5 max-md:pb-3 md:text-sm dark:text-immich-dark-fg'}
      style:width={isBlockLayout ? undefined : timelineDay.width + 'px'}
      style:max-width={isBlockLayout ? timelineDay.blockLabelWidth + 'px' : undefined}
      style:height={isBlockLayout ? BLOCK_DAY_LINE + 'px' : undefined}
      style:top={isBlockLayout ? -BLOCK_DAY_LINE + 'px' : undefined}
      style:inset-inline-start={isBlockLayout ? (timelineDay.viewerAssets[0]?.position?.left ?? 0) + 'px' : undefined}
    >
      {#if !singleSelect}
        {const isTimelineDaySelected = $derived(assetInteraction.selectedGroup.has(timelineDay.groupTitle))}
        <div
          class="w-0 shrink-0 overflow-hidden transition-all duration-200 ease-out hover:cursor-pointer"
          class:w-8={!isBlockLayout && (hoveredTimelineDay === timelineDay.groupTitle || isTimelineDaySelected)}
          class:w-6={isBlockLayout && (hoveredTimelineDay === timelineDay.groupTitle || isTimelineDaySelected)}
          data-testid="select-day"
          onclick={() => onTimelineDaySelect(timelineDay, assetsSnapshot(timelineDay.getAssets()))}
          onkeydown={() => onTimelineDaySelect(timelineDay, assetsSnapshot(timelineDay.getAssets()))}
        >
          {#if isTimelineDaySelected}
            <Icon icon={mdiCheckCircle} size={isBlockLayout ? '18' : '24'} class="text-primary" />
          {:else}
            <Icon icon={mdiCircleOutline} size={isBlockLayout ? '18' : '24'} class="text-light-500" />
          {/if}
        </div>
      {/if}

      <span
        class={['truncate first-letter:capitalize', { 'w-full': !isBlockLayout }]}
        title={getTimelineDayFullDate(timelineDay)}
      >
        {timelineDay.groupTitle}
      </span>
    </div>

    <AssetLayout
      {manager}
      viewerAssets={timelineDay.activeViewerAssets}
      height={timelineDay.height}
      width={timelineDay.width}
      {customThumbnailLayout}
    >
      {#snippet thumbnail({ asset, position })}
        {@render thumbnailWithGroup({ asset, position, timelineDay, groupIndex })}
      {/snippet}
    </AssetLayout>
  </section>
{/each}

<style>
  section {
    contain: layout paint style;
  }

  section.block-day {
    contain: layout style;
  }
</style>
