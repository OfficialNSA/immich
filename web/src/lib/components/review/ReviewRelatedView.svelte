<script lang="ts">
  import ReviewAssetPreview from '#lib/components/review/ReviewAssetPreview.svelte';
  import { executeMutation } from '#lib/queries/client.ts';
  import { searchRelatedMutation, sortAssetsMutation } from '#lib/queries/review.query.ts';
  import { locale } from '#lib/stores/preferences.store.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import {
    AssetMediaSize,
    ReviewReasonType,
    type ReviewReasonDto,
    type ReviewRelatedAssetDto,
    type ReviewRelatedResponseDto,
  } from '@immich/sdk';
  import { Badge, Button, Icon, LoadingSpinner, Text, toastManager } from '@immich/ui';
  import {
    mdiAccountMultipleOutline,
    mdiArrowLeft,
    mdiCalendarMonthOutline,
    mdiCheck,
    mdiCheckCircle,
    mdiClockOutline,
    mdiImageMultipleOutline,
    mdiMapMarkerOutline,
    mdiRefresh,
  } from '@mdi/js';
  import { DateTime } from 'luxon';
  import { onMount } from 'svelte';
  import { t } from 'svelte-i18n';
  import { SvelteSet } from 'svelte/reactivity';

  type Props = {
    assetIds: string[];
    folderPath: string;
    onBack: () => void;
    onDone: (sortedIds: string[]) => void;
  };

  const { assetIds, folderPath, onBack, onDone }: Props = $props();

  const MAX_THUMBNAILS = 16;
  const MAX_SELECTION_THUMBNAILS = 12;
  const NEAR_MINUTES = 90;
  const DAY_START_HOURS = 4;

  const reasonIcons: Partial<Record<ReviewReasonType, string>> = {
    [ReviewReasonType.Calendar]: mdiCalendarMonthOutline,
    [ReviewReasonType.Time]: mdiClockOutline,
    [ReviewReasonType.Place]: mdiMapMarkerOutline,
    [ReviewReasonType.People]: mdiAccountMultipleOutline,
    [ReviewReasonType.Similar]: mdiImageMultipleOutline,
  };

  let related = $state<ReviewRelatedResponseDto>();
  let isLoading = $state(true);
  let isSorting = $state(false);
  let preview = $state<{ assetIds: string[]; assetId: string; title: string }>();
  const selectedIds = new SvelteSet<string>();
  const expandedDays = new SvelteSet<string>();

  const load = async () => {
    isLoading = true;
    const response = await executeMutation(searchRelatedMutation, [
      { reviewRelatedSearchDto: { assetIds, folderPath } },
    ]);
    if (response) {
      related = response;
      selectedIds.clear();
      for (const { id } of response.candidates.filter(({ isSuggested }) => isSuggested)) {
        selectedIds.add(id);
      }
    }
    isLoading = false;
  };

  onMount(() => void load());

  const toDay = (localDateTime: string) =>
    DateTime.fromISO(localDateTime, { zone: 'utc' }).minus({ hours: DAY_START_HOURS }).toISODate() ?? '';

  const formatDate = (date: string) =>
    DateTime.fromISO(date).setLocale($locale).toLocaleString({
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

  const formatTime = (localDateTime: string) =>
    DateTime.fromISO(localDateTime, { zone: 'utc' }).setLocale($locale).toLocaleString(DateTime.TIME_SIMPLE);

  const reasonLabel = (reason: ReviewReasonDto) => {
    switch (reason.type) {
      case ReviewReasonType.Time: {
        const minutes = Number(reason.label);
        return minutes <= NEAR_MINUTES ? $t('review_related_time', { values: { minutes } }) : $t('review_related_span');
      }
      case ReviewReasonType.Place: {
        return reason.label || $t('review_related_place');
      }
      case ReviewReasonType.Similar: {
        return $t('review_similar', { values: { percent: reason.label } });
      }
      default: {
        return reason.label;
      }
    }
  };

  const describe = (candidate: ReviewRelatedAssetDto) =>
    [formatTime(candidate.localDateTime), ...candidate.reasons.map((reason) => reasonLabel(reason))].join(' · ');

  const days = $derived.by(() => {
    const groups = new Map<string, ReviewRelatedAssetDto[]>();
    for (const candidate of related?.candidates ?? []) {
      const day = toDay(candidate.localDateTime);
      groups.set(day, [...(groups.get(day) ?? []), candidate]);
    }
    return [...groups].map(([date, candidates]) => ({ date, candidates }));
  });

  const candidatesById = $derived(new Map((related?.candidates ?? []).map((candidate) => [candidate.id, candidate])));

  const toggle = (id: string) => {
    if (selectedIds.has(id)) {
      selectedIds.delete(id);
    } else {
      selectedIds.add(id);
    }
  };

  const setAll = (candidates: ReviewRelatedAssetDto[], checked: boolean) => {
    for (const { id } of candidates) {
      if (checked) {
        selectedIds.add(id);
      } else {
        selectedIds.delete(id);
      }
    }
  };

  const toggleDay = (date: string) => {
    if (expandedDays.has(date)) {
      expandedDays.delete(date);
    } else {
      expandedDays.add(date);
    }
  };

  const openPreview = (date: string, candidates: ReviewRelatedAssetDto[], assetId: string) => {
    preview = { assetIds: candidates.map(({ id }) => id), assetId, title: formatDate(date) };
  };

  const totalCount = $derived(assetIds.length + selectedIds.size);

  const handleSort = async () => {
    isSorting = true;
    try {
      await executeMutation(
        sortAssetsMutation,
        [{ reviewSortDto: { assetIds: [...assetIds, ...selectedIds], folderPath } }],
        {
          onSuccess: (response) => {
            const sortedIds = response.results.filter(({ success }) => success).map(({ id }) => id);
            const failed = response.results.length - sortedIds.length;
            toastManager.primary(
              $t('review_sorted_count', { values: { count: sortedIds.length, folder: response.folderPath } }),
            );
            if (failed > 0) {
              toastManager.warning($t('review_sort_failed_count', { values: { count: failed } }));
            }
            onDone(sortedIds);
          },
        },
      );
    } finally {
      isSorting = false;
    }
  };
</script>

{#if preview}
  {@const current = preview}
  {@const candidate = candidatesById.get(current.assetId)}
  <ReviewAssetPreview
    assetIds={current.assetIds}
    assetId={current.assetId}
    title={candidate ? `${current.title} · ${describe(candidate)}` : current.title}
    isSelected={(id) => selectedIds.has(id)}
    onToggle={toggle}
    onNavigate={(id) => (preview = { ...current, assetId: id })}
    onClose={() => (preview = undefined)}
  />
{/if}

<div class="flex flex-col gap-4">
  <div class="flex items-center gap-2">
    <Button size="small" variant="ghost" color="secondary" leadingIcon={mdiArrowLeft} onclick={onBack}>
      {$t('back')}
    </Button>
    <div class="flex min-w-0 grow flex-col">
      <Text fontWeight="semi-bold" class="truncate">{$t('review_related_title')}</Text>
      <Text size="tiny" color="muted" class="truncate font-mono">{folderPath}</Text>
    </div>
  </div>

  {#if isLoading}
    <div class="flex flex-col items-center gap-3 py-10">
      <LoadingSpinner size="giant" />
      <Text color="muted">{$t('review_related_searching')}</Text>
    </div>
  {:else if !related}
    <div class="flex flex-col items-center gap-3 py-10">
      <Button leadingIcon={mdiRefresh} size="small" onclick={load}>{$t('review_analyze_again')}</Button>
    </div>
  {:else}
    <section class="flex flex-wrap items-center gap-2 rounded-xl bg-subtle p-3">
      <Text size="small" color="muted">{$t('review_series_search_by')}</Text>
      {#each related.dates as date (date)}
        <Badge size="tiny" shape="round" leadingIcon={mdiClockOutline}>{formatDate(date)}</Badge>
      {/each}
      {#each related.eventTitles as title (title)}
        <Badge size="tiny" shape="round" leadingIcon={mdiCalendarMonthOutline}>{title}</Badge>
      {/each}
      <Badge size="tiny" shape="round" leadingIcon={mdiMapMarkerOutline}>{$t('review_related_place')}</Badge>
      <Badge size="tiny" shape="round" leadingIcon={mdiAccountMultipleOutline}>{$t('people')}</Badge>
      <Badge size="tiny" shape="round" leadingIcon={mdiImageMultipleOutline}>{$t('review_related_similar')}</Badge>
    </section>

    <section class="flex flex-col gap-2">
      <Text fontWeight="semi-bold">
        {$t('review_series_selection')} · {$t('review_photo_count', { values: { count: assetIds.length } })}
      </Text>
      <div class="flex flex-wrap gap-1">
        {#each assetIds.slice(0, MAX_SELECTION_THUMBNAILS) as assetId (assetId)}
          <button
            type="button"
            class="size-14 cursor-zoom-in overflow-hidden rounded-md"
            aria-label={$t('view')}
            onclick={() => (preview = { assetIds, assetId, title: $t('review_series_selection') })}
          >
            <img
              src={getAssetMediaUrl({ id: assetId, size: AssetMediaSize.Thumbnail })}
              alt=""
              loading="lazy"
              class="size-full object-cover"
            />
          </button>
        {/each}
        {#if assetIds.length > MAX_SELECTION_THUMBNAILS}
          <div class="flex size-14 items-center justify-center rounded-md bg-subtle">
            <Text size="tiny" color="muted">+{assetIds.length - MAX_SELECTION_THUMBNAILS}</Text>
          </div>
        {/if}
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <div class="flex items-center gap-2">
        <Text fontWeight="semi-bold" class="grow">
          {$t('review_related_candidates', { values: { count: related.candidates.length } })}
        </Text>
        {#if related.candidates.length > 0}
          <Button size="tiny" variant="ghost" onclick={() => setAll(related?.candidates ?? [], true)}>
            {$t('select_all')}
          </Button>
          <Button size="tiny" variant="ghost" onclick={() => setAll(related?.candidates ?? [], false)}>
            {$t('unselect_all')}
          </Button>
        {/if}
      </div>

      {#each days as { date, candidates } (date)}
        {@const isExpanded = expandedDays.has(date)}
        {@const selectedCount = candidates.filter(({ id }) => selectedIds.has(id)).length}
        <div class="flex flex-col gap-2 rounded-xl border border-gray-200 p-3 dark:border-gray-700">
          <div class="flex items-center gap-2">
            <Text size="small" fontWeight="semi-bold" class="grow">{formatDate(date)}</Text>
            <Text size="tiny" color="muted">{selectedCount} / {candidates.length}</Text>
            <Button size="tiny" variant="ghost" onclick={() => setAll(candidates, selectedCount < candidates.length)}>
              {selectedCount < candidates.length ? $t('select_all') : $t('unselect_all')}
            </Button>
          </div>
          <div class="flex flex-wrap gap-1">
            {#each isExpanded ? candidates : candidates.slice(0, MAX_THUMBNAILS) as candidate (candidate.id)}
              {@const selected = selectedIds.has(candidate.id)}
              <div class="relative size-20 overflow-hidden rounded-md" title={describe(candidate)}>
                <button
                  type="button"
                  class="size-full cursor-zoom-in"
                  aria-label={$t('view')}
                  onclick={() => openPreview(date, candidates, candidate.id)}
                >
                  <img
                    src={getAssetMediaUrl({ id: candidate.id, size: AssetMediaSize.Thumbnail })}
                    alt=""
                    loading="lazy"
                    class={['size-full object-cover transition-all', !selected && 'opacity-40 grayscale']}
                  />
                </button>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  aria-label={$t('review_toggle_photo')}
                  class="absolute start-0 top-0 p-1"
                  onclick={() => toggle(candidate.id)}
                >
                  {#if selected}
                    <div class="rounded-full bg-[#D9DCEF] dark:bg-[#232932]">
                      <Icon icon={mdiCheckCircle} size="20" class="text-primary" />
                    </div>
                  {:else}
                    <Icon icon={mdiCheckCircle} size="20" class="text-white/80 drop-shadow hover:text-white" />
                  {/if}
                </button>
                {#if candidate.reasons.length > 0}
                  <div
                    class="pointer-events-none absolute inset-x-0 bottom-0 flex gap-0.5 bg-linear-to-t from-black/60 to-transparent px-1 pt-3 pb-0.5 text-white"
                  >
                    {#each candidate.reasons as reason, reasonIndex (reasonIndex)}
                      {@const icon = reasonIcons[reason.type]}
                      {#if icon}
                        <Icon {icon} size="12" />
                      {/if}
                    {/each}
                  </div>
                {/if}
              </div>
            {/each}
            {#if candidates.length > MAX_THUMBNAILS}
              <button
                type="button"
                class="flex size-20 items-center justify-center rounded-md bg-subtle hover:bg-gray-200 dark:hover:bg-gray-700"
                onclick={() => toggleDay(date)}
              >
                <Text size="small" color="muted">
                  {isExpanded ? $t('show_less') : `+${candidates.length - MAX_THUMBNAILS}`}
                </Text>
              </button>
            {/if}
          </div>
        </div>
      {:else}
        <Text size="small" color="muted">{$t('review_related_none')}</Text>
      {/each}
    </section>

    <div class="sticky bottom-0 flex justify-end bg-light py-2 dark:bg-subtle">
      <Button leadingIcon={mdiCheck} loading={isSorting} disabled={isSorting} onclick={handleSort}>
        {$t('review_related_sort', { values: { count: totalCount } })}
      </Button>
    </div>
  {/if}
</div>
