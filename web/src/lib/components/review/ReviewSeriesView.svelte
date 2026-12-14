<script lang="ts">
  import ReviewAssetPreview from '#lib/components/review/ReviewAssetPreview.svelte';
  import { executeMutation } from '#lib/queries/client.ts';
  import { searchSeriesMutation, sortSeriesMutation } from '#lib/queries/review.query.ts';
  import { locale } from '#lib/stores/preferences.store.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { AssetMediaSize, ReviewReasonType, type ReviewMeetingDto, type ReviewSeriesResponseDto } from '@immich/sdk';
  import { Badge, Button, Checkbox, Icon, Input, LoadingSpinner, Text, toastManager } from '@immich/ui';
  import {
    mdiArrowLeft,
    mdiCalendarMonthOutline,
    mdiCheck,
    mdiCheckCircle,
    mdiClockOutline,
    mdiRefresh,
  } from '@mdi/js';
  import { DateTime, Info } from 'luxon';
  import { onMount } from 'svelte';
  import { t } from 'svelte-i18n';
  import { SvelteSet } from 'svelte/reactivity';

  type Props = {
    assetIds: string[];
    seriesName: string;
    onBack: () => void;
    onDone: (sortedIds: string[]) => void;
  };

  const { assetIds, seriesName, onBack, onDone }: Props = $props();

  const MAX_THUMBNAILS = 8;

  let series = $state<ReviewSeriesResponseDto>();
  let isLoading = $state(true);
  let isSorting = $state(false);
  let names = $state<Record<string, string>>({});
  let preview = $state<{ assetIds: string[]; assetId: string; title: string; date: string; isCandidate: boolean }>();
  const checkedDates = new SvelteSet<string>();
  const excludedIds = new SvelteSet<string>();
  const expandedRows = new SvelteSet<string>();

  const load = async () => {
    isLoading = true;
    const response = await executeMutation(searchSeriesMutation, [{ reviewSeriesSearchDto: { seriesName, assetIds } }]);
    if (response) {
      series = response;
      names = Object.fromEntries(
        [...response.selection, ...response.candidates].map(({ date, name }) => [date, name] as const),
      );
      checkedDates.clear();
      for (const meeting of response.candidates.filter(({ isCalendarMatch }) => isCalendarMatch)) {
        checkedDates.add(meeting.date);
      }
      excludedIds.clear();
    }
    isLoading = false;
  };

  onMount(() => void load());

  const toWeekday = (weekday: number) => Info.weekdays('long', { locale: $locale })[weekday - 1] ?? '';

  const formatDate = (date: string) =>
    DateTime.fromISO(date).setLocale($locale).toLocaleString({ weekday: 'short', day: '2-digit', month: '2-digit' });

  const formatSchedule = (label: string) => {
    const [weekday, time] = label.split(' ');
    return [toWeekday(Number(weekday)), time].filter(Boolean).join(' ');
  };

  const toFolderPath = (date: string) => {
    const name = names[date]?.trim();
    return `${date.slice(0, 4)}/${series?.seriesName ?? seriesName}/${date}${name ? ` ${name}` : ''}`;
  };

  const getIncludedIds = (meeting: ReviewMeetingDto) => meeting.assetIds.filter((id) => !excludedIds.has(id));

  const toggleAsset = (id: string, meeting: { date: string; assetIds: string[] }, isCandidate: boolean) => {
    if (isPhotoSelected(id, meeting.date, isCandidate)) {
      excludedIds.add(id);
      return;
    }

    if (isCandidate && !checkedDates.has(meeting.date)) {
      for (const otherId of meeting.assetIds) {
        excludedIds.add(otherId);
      }
      checkedDates.add(meeting.date);
    }
    excludedIds.delete(id);
  };

  const openPreview = (meeting: ReviewMeetingDto, assetId: string, isCandidate: boolean) => {
    const name = names[meeting.date]?.trim();
    preview = {
      assetIds: meeting.assetIds,
      assetId,
      title: `${formatDate(meeting.date)} ${meeting.date.slice(0, 4)}${name ? ` · ${name}` : ''}`,
      date: meeting.date,
      isCandidate,
    };
  };

  const isPhotoSelected = (id: string, date: string, isCandidate: boolean) =>
    !excludedIds.has(id) && (!isCandidate || checkedDates.has(date));

  const toggleRow = (key: string) => {
    if (expandedRows.has(key)) {
      expandedRows.delete(key);
    } else {
      expandedRows.add(key);
    }
  };

  const toggleMeeting = (date: string, checked: boolean) => {
    if (checked) {
      checkedDates.add(date);
    } else {
      checkedDates.delete(date);
    }
  };

  const setAll = (checked: boolean) => {
    checkedDates.clear();
    if (checked) {
      for (const { date } of series?.candidates ?? []) {
        checkedDates.add(date);
      }
    }
  };

  const meetings = $derived(
    [...(series?.selection ?? []), ...(series?.candidates ?? []).filter(({ date }) => checkedDates.has(date))]
      .map((meeting) => ({ date: meeting.date, name: names[meeting.date] ?? '', assetIds: getIncludedIds(meeting) }))
      .filter(({ assetIds }) => assetIds.length > 0),
  );

  const photoCount = $derived(meetings.reduce((total, { assetIds }) => total + assetIds.length, 0));

  const meetingCount = $derived(new Set(meetings.map(({ date }) => date)).size);

  const handleSort = async () => {
    if (meetings.length === 0) {
      return;
    }

    isSorting = true;
    try {
      await executeMutation(sortSeriesMutation, [{ reviewSeriesSortDto: { seriesName, meetings } }], {
        onSuccess: (response) => {
          const sortedIds = response.results.filter(({ success }) => success).map(({ id }) => id);
          const failed = response.results.length - sortedIds.length;
          toastManager.primary(
            $t('review_series_sorted', {
              values: { count: sortedIds.length, meetings: response.folderPaths.length, name: seriesName },
            }),
          );
          if (failed > 0) {
            toastManager.warning($t('review_sort_failed_count', { values: { count: failed } }));
          }
          onDone(sortedIds);
        },
      });
    } finally {
      isSorting = false;
    }
  };
</script>

{#snippet meetingRow(meeting: ReviewMeetingDto, isCandidate: boolean)}
  {@const checked = !isCandidate || checkedDates.has(meeting.date)}
  {@const id = `review-meeting-${meeting.date}`}
  {@const rowKey = `${isCandidate}-${meeting.date}`}
  {@const isExpanded = expandedRows.has(rowKey)}
  <div
    class={[
      'flex flex-col gap-2 rounded-xl border p-3',
      checked
        ? 'border-gray-200 dark:border-gray-700'
        : 'border-dashed border-gray-200 opacity-60 dark:border-gray-700',
    ]}
  >
    <div class="flex items-center gap-3">
      {#if isCandidate}
        <Checkbox {id} size="tiny" {checked} onCheckedChange={(value) => toggleMeeting(meeting.date, value === true)} />
      {/if}
      <label for={isCandidate ? id : undefined} class="w-28 shrink-0 cursor-pointer">
        <Text size="small" fontWeight="semi-bold">{formatDate(meeting.date)}</Text>
        <Text size="tiny" color="muted">{meeting.date.slice(0, 4)}</Text>
      </label>
      <div class="flex min-w-0 grow flex-col gap-1">
        <Input
          size="small"
          bind:value={names[meeting.date]}
          placeholder={$t('review_meeting_name')}
          aria-label={$t('review_meeting_name')}
          disabled={!checked}
        />
        <Text size="tiny" color="muted" class="truncate font-mono">{toFolderPath(meeting.date)}</Text>
      </div>
      <Text size="tiny" color="muted" class="shrink-0">
        {$t('review_photo_count', { values: { count: getIncludedIds(meeting).length } })}
      </Text>
    </div>
    {#if meeting.reasons.length > 0}
      <div class="flex flex-wrap gap-1">
        {#each meeting.reasons as reason, reasonIndex (reasonIndex)}
          {#if reason.type === ReviewReasonType.Schedule}
            <Badge size="tiny" shape="round" leadingIcon={mdiClockOutline}>{formatSchedule(reason.label)}</Badge>
          {:else}
            <Badge size="tiny" shape="round" leadingIcon={mdiCalendarMonthOutline}>{reason.label}</Badge>
          {/if}
        {/each}
      </div>
    {/if}
    <div class="flex flex-wrap gap-1">
      {#each isExpanded ? meeting.assetIds : meeting.assetIds.slice(0, MAX_THUMBNAILS) as assetId (assetId)}
        {@const selected = isPhotoSelected(assetId, meeting.date, isCandidate)}
        <div class="group relative size-20 overflow-hidden rounded-md">
          <button
            type="button"
            class="size-full cursor-zoom-in"
            aria-label={$t('view')}
            onclick={() => openPreview(meeting, assetId, isCandidate)}
          >
            <img
              src={getAssetMediaUrl({ id: assetId, size: AssetMediaSize.Thumbnail })}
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
            onclick={() => toggleAsset(assetId, meeting, isCandidate)}
          >
            {#if selected}
              <div class="rounded-full bg-[#D9DCEF] dark:bg-[#232932]">
                <Icon icon={mdiCheckCircle} size="20" class="text-primary" />
              </div>
            {:else}
              <Icon icon={mdiCheckCircle} size="20" class="text-white/80 drop-shadow hover:text-white" />
            {/if}
          </button>
        </div>
      {/each}
      {#if meeting.assetIds.length > MAX_THUMBNAILS}
        <button
          type="button"
          class="flex size-20 items-center justify-center rounded-md bg-subtle hover:bg-gray-200 dark:hover:bg-gray-700"
          onclick={() => toggleRow(rowKey)}
        >
          <Text size="small" color="muted">
            {isExpanded ? $t('show_less') : `+${meeting.assetIds.length - MAX_THUMBNAILS}`}
          </Text>
        </button>
      {/if}
    </div>
  </div>
{/snippet}

{#if preview}
  {@const current = preview}
  <ReviewAssetPreview
    assetIds={current.assetIds}
    assetId={current.assetId}
    title={current.title}
    isSelected={(id) => isPhotoSelected(id, current.date, current.isCandidate)}
    onToggle={(id) => toggleAsset(id, current, current.isCandidate)}
    onNavigate={(id) => (preview = { ...current, assetId: id })}
    onClose={() => (preview = undefined)}
  />
{/if}

<div class="flex flex-col gap-4">
  <div class="flex items-center gap-2">
    <Button size="small" variant="ghost" color="secondary" leadingIcon={mdiArrowLeft} onclick={onBack}>
      {$t('back')}
    </Button>
    <Text fontWeight="semi-bold" class="grow truncate">
      {$t('review_series_title', { values: { name: seriesName } })}
    </Text>
  </div>

  {#if isLoading}
    <div class="flex flex-col items-center gap-3 py-10">
      <LoadingSpinner size="giant" />
      <Text color="muted">{$t('review_series_searching')}</Text>
    </div>
  {:else if !series}
    <div class="flex flex-col items-center gap-3 py-10">
      <Button leadingIcon={mdiRefresh} size="small" onclick={load}>{$t('review_analyze_again')}</Button>
    </div>
  {:else}
    <section class="flex flex-wrap items-center gap-2 rounded-xl bg-subtle p-3">
      <Text size="small" color="muted">{$t('review_series_search_by')}</Text>
      {#each series.calendarTitles as title (title)}
        <Badge size="tiny" shape="round" leadingIcon={mdiCalendarMonthOutline}>{title}</Badge>
      {:else}
        <Text size="small" color="muted">{$t('review_series_no_calendar')}</Text>
      {/each}
      {#if series.schedule}
        <Badge size="tiny" shape="round" leadingIcon={mdiClockOutline}>
          {toWeekday(series.schedule.weekday)}
          {series.schedule.from}–{series.schedule.to}
        </Badge>
      {/if}
    </section>

    <section class="flex flex-col gap-2">
      <Text fontWeight="semi-bold">{$t('review_series_selection')}</Text>
      {#each series.selection as meeting (meeting.date)}
        {@render meetingRow(meeting, false)}
      {/each}
    </section>

    <section class="flex flex-col gap-2">
      <div class="flex items-center gap-2">
        <Text fontWeight="semi-bold" class="grow">
          {$t('review_series_candidates', { values: { count: series.candidates.length } })}
        </Text>
        {#if series.candidates.length > 0}
          <Button size="tiny" variant="ghost" onclick={() => setAll(true)}>{$t('select_all')}</Button>
          <Button size="tiny" variant="ghost" onclick={() => setAll(false)}>{$t('unselect_all')}</Button>
        {/if}
      </div>
      {#each series.candidates as meeting (meeting.date)}
        {@render meetingRow(meeting, true)}
      {:else}
        <Text size="small" color="muted">{$t('review_series_no_candidates')}</Text>
      {/each}
    </section>

    <div class="sticky bottom-0 flex justify-end bg-light py-2 dark:bg-subtle">
      <Button
        leadingIcon={mdiCheck}
        loading={isSorting}
        disabled={isSorting || meetings.length === 0}
        onclick={handleSort}
      >
        {$t('review_series_create', { values: { count: meetingCount, photos: photoCount } })}
      </Button>
    </div>
  {/if}
</div>
