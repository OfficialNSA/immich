<script lang="ts">
  import ReviewRelatedView from '#lib/components/review/ReviewRelatedView.svelte';
  import ReviewSeriesView from '#lib/components/review/ReviewSeriesView.svelte';
  import { createQuery, executeMutation } from '#lib/queries/client.ts';
  import { analyzeAssetsQuery, prepareAssetsMutation, sortAssetsMutation } from '#lib/queries/review.query.ts';
  import { locale } from '#lib/stores/preferences.store.ts';
  import {
    ReviewReasonType,
    type ReviewAlbumMatchDto,
    type ReviewReasonDto,
    type ReviewSuggestionDto,
  } from '@immich/sdk';
  import {
    Badge,
    Button,
    Field,
    IconButton,
    Input,
    LoadingSpinner,
    Modal,
    ModalBody,
    Text,
    toastManager,
  } from '@immich/ui';
  import {
    mdiAccountMultipleOutline,
    mdiCalendarMonthOutline,
    mdiCalendarSync,
    mdiCheck,
    mdiClockOutline,
    mdiClose,
    mdiFolderOutline,
    mdiImageFilterHdr,
    mdiImageMultipleOutline,
    mdiImagePlusOutline,
    mdiMagnify,
    mdiMapMarkerOutline,
    mdiPencilOutline,
    mdiRefresh,
    mdiTextBoxOutline,
  } from '@mdi/js';
  import { Info } from 'luxon';
  import { t } from 'svelte-i18n';

  type Props = {
    assetIds: string[];
    onClose: (result?: { sortedIds: string[] }) => void;
  };

  const { assetIds, onClose }: Props = $props();

  const query = createQuery(() => analyzeAssetsQuery(assetIds));
  const analysis = $derived(query.data);

  let editing = $state<{ index: number; parent: string; name: string }>();
  let sortingPath = $state<string>();
  let seriesName = $state('');
  let isSeriesOpen = $state(false);
  let relatedFolder = $state<string>();

  const reasonIcons: Record<ReviewReasonType, string> = {
    [ReviewReasonType.Existing]: mdiFolderOutline,
    [ReviewReasonType.Calendar]: mdiCalendarMonthOutline,
    [ReviewReasonType.People]: mdiAccountMultipleOutline,
    [ReviewReasonType.Place]: mdiMapMarkerOutline,
    [ReviewReasonType.Scene]: mdiImageFilterHdr,
    [ReviewReasonType.Caption]: mdiTextBoxOutline,
    [ReviewReasonType.Date]: mdiCalendarMonthOutline,
    [ReviewReasonType.Similar]: mdiImageMultipleOutline,
    [ReviewReasonType.Schedule]: mdiClockOutline,
    [ReviewReasonType.Time]: mdiClockOutline,
  };

  const MAX_ALBUM_ROWS = 6;

  let albumSearch = $state('');

  const splitPath = (folderPath: string) => {
    const index = folderPath.lastIndexOf('/');
    return index === -1
      ? { parent: '', name: folderPath }
      : { parent: folderPath.slice(0, index), name: folderPath.slice(index + 1) };
  };

  const joinPath = (parent: string, name: string) =>
    [...parent.split('/'), name]
      .map((segment) => segment.trim())
      .filter(Boolean)
      .join('/');

  const reasonLabel = (reason: ReviewReasonDto) => {
    switch (reason.type) {
      case ReviewReasonType.Existing: {
        return $t('review_existing_folder');
      }
      case ReviewReasonType.Similar: {
        return $t('review_similar', { values: { percent: reason.label } });
      }
      case ReviewReasonType.Schedule: {
        const weekday = Info.weekdays('long', { locale: $locale })[Number(reason.label) - 1] ?? reason.label;
        return $t('review_same_weekday', { values: { weekday } });
      }
      default: {
        return reason.label;
      }
    }
  };

  const albumRows = $derived.by(() => {
    if (!analysis) {
      return [];
    }

    const terms = albumSearch.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) {
      const suggested = new Set(analysis.suggestions.map(({ folderPath }) => folderPath));
      return analysis.albums.filter((album) => !suggested.has(getAlbumTarget(album))).slice(0, MAX_ALBUM_ROWS);
    }

    return analysis.albums
      .filter(({ folderPath }) => terms.every((term) => folderPath.toLocaleLowerCase().includes(term)))
      .slice(0, MAX_ALBUM_ROWS);
  });

  const toSeriesName = (title: string) =>
    title
      .replaceAll(/\[[^\]]*\]/g, ' ')
      .replaceAll(/\s+/g, ' ')
      .trim() || title;

  const getAlbumTarget = (album: ReviewAlbumMatchDto) => album.targetFolderPath ?? album.folderPath;

  const openSeries = (event: SubmitEvent) => {
    event.preventDefault();
    if (seriesName.trim()) {
      isSeriesOpen = true;
    }
  };

  const formatAlbumDates = (startDate: string | null, endDate: string | null) =>
    !startDate || startDate === endDate ? (startDate ?? '') : `${startDate} – ${endDate}`;

  const missing = $derived.by(() => {
    if (!analysis) {
      return 0;
    }

    const { status } = analysis;
    return Math.max(
      status.total - status.withPreview,
      status.smartSearchEnabled ? status.total - status.withSmartSearch : 0,
      status.facesEnabled ? status.total - status.withFaces : 0,
      status.captionEnabled ? status.total - status.withCaption : 0,
    );
  });

  const startEditing = (index: number, suggestion: ReviewSuggestionDto) => {
    editing = { index, ...splitPath(suggestion.folderPath) };
  };

  const submitEditing = async (event: SubmitEvent) => {
    event.preventDefault();
    if (!editing || !editing.name.trim() || sortingPath) {
      return;
    }

    await handleSort(joinPath(editing.parent, editing.name));
  };

  const cancelEditing = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      editing = undefined;
    }
  };

  const handleSort = async (folderPath: string) => {
    sortingPath = folderPath;
    try {
      await executeMutation(sortAssetsMutation, [{ reviewSortDto: { assetIds, folderPath } }], {
        onSuccess: (response) => {
          const sortedIds = response.results.filter(({ success }) => success).map(({ id }) => id);
          const failed = response.results.length - sortedIds.length;
          toastManager.primary(
            $t('review_sorted_count', { values: { count: sortedIds.length, folder: response.folderPath } }),
          );
          if (failed > 0) {
            toastManager.warning($t('review_sort_failed_count', { values: { count: failed } }));
          }
          onClose({ sortedIds });
        },
      });
    } finally {
      sortingPath = undefined;
    }
  };

  const handlePrepare = async () => {
    await executeMutation(prepareAssetsMutation, [{ reviewAnalyzeDto: { assetIds } }]);
  };
</script>

<Modal title={$t('review_analyze_title', { values: { count: assetIds.length } })} {onClose} size="large">
  <ModalBody>
    {#if isSeriesOpen}
      <ReviewSeriesView
        {assetIds}
        seriesName={seriesName.trim()}
        onBack={() => (isSeriesOpen = false)}
        onDone={(sortedIds) => onClose({ sortedIds })}
      />
    {:else if relatedFolder}
      <ReviewRelatedView
        {assetIds}
        folderPath={relatedFolder}
        onBack={() => (relatedFolder = undefined)}
        onDone={(sortedIds) => onClose({ sortedIds })}
      />
    {:else if query.isPending}
      <div class="flex flex-col items-center gap-3 py-10">
        <LoadingSpinner size="giant" />
        <Text color="muted">{$t('review_analyzing', { values: { count: assetIds.length } })}</Text>
      </div>
    {:else if query.isError || !analysis}
      <div class="flex flex-col items-center gap-3 py-10">
        <Text color="danger">{$t('errors.unable_to_analyze_assets')}</Text>
        <Button leadingIcon={mdiRefresh} size="small" onclick={() => query.refetch()}>
          {$t('review_analyze_again')}
        </Button>
      </div>
    {:else}
      <div class="flex flex-col gap-5">
        <section class="flex flex-col gap-2 rounded-xl bg-subtle p-3">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Text size="small">
              {$t('review_status_date', { values: { date: analysis.date, endDate: analysis.endDate } })}
            </Text>
            <Text size="small" color="muted">
              {$t('review_status_calendars', { values: { count: analysis.status.calendarCount } })}
            </Text>
            {#if analysis.status.smartSearchEnabled}
              <Text size="small" color="muted">
                {$t('review_status_scenes', {
                  values: { done: analysis.status.withSmartSearch, total: analysis.status.total },
                })}
              </Text>
            {/if}
            {#if analysis.status.facesEnabled}
              <Text size="small" color="muted">
                {$t('review_status_faces', {
                  values: { done: analysis.status.withFaces, total: analysis.status.total },
                })}
              </Text>
            {/if}
            {#if analysis.status.captionEnabled}
              <Text size="small" color="muted">
                {$t('review_status_captions', {
                  values: { done: analysis.status.withCaption, total: analysis.status.total },
                })}
              </Text>
            {/if}
            <Text size="tiny" color="muted">
              {$t('review_status_duration', { values: { duration: analysis.status.durationMs } })}
            </Text>
          </div>
          {#if missing > 0}
            <div class="flex flex-wrap items-center gap-2">
              <Text size="small" color="warning">{$t('review_status_incomplete', { values: { count: missing } })}</Text>
              <Button size="tiny" variant="outline" onclick={handlePrepare}>{$t('review_prepare')}</Button>
              <Button size="tiny" variant="ghost" leadingIcon={mdiRefresh} onclick={() => query.refetch()}>
                {$t('review_analyze_again')}
              </Button>
            </div>
          {/if}
        </section>

        <section class="flex flex-col gap-2">
          <Text fontWeight="semi-bold">{$t('review_suggestions')}</Text>
          {#each analysis.suggestions as suggestion, index (suggestion.folderPath)}
            <div class="flex items-center gap-3 rounded-xl border border-gray-200 p-3 dark:border-gray-700">
              {#if editing?.index === index}
                <form class="flex grow items-center gap-3" onsubmit={submitEditing}>
                  <div class="flex grow flex-col gap-2">
                    <Field label={$t('review_folder')}>
                      <Input bind:value={editing.parent} onkeydown={cancelEditing} />
                    </Field>
                    <Field label={$t('name')}>
                      <Input bind:value={editing.name} onkeydown={cancelEditing} autofocus />
                    </Field>
                    <Text size="tiny" color="muted" class="font-mono">{joinPath(editing.parent, editing.name)}</Text>
                  </div>
                  <div class="flex flex-col gap-1">
                    <IconButton
                      icon={mdiCheck}
                      color="primary"
                      shape="round"
                      aria-label={$t('review_accept')}
                      type="submit"
                      disabled={!editing.name.trim() || !!sortingPath}
                      loading={sortingPath === joinPath(editing.parent, editing.name)}
                    />
                    <IconButton
                      icon={mdiImagePlusOutline}
                      variant="ghost"
                      color="secondary"
                      shape="round"
                      aria-label={$t('review_related_add')}
                      title={$t('review_related_add')}
                      type="button"
                      disabled={!editing.name.trim() || !!sortingPath}
                      onclick={() => editing && (relatedFolder = joinPath(editing.parent, editing.name))}
                    />
                    <IconButton
                      icon={mdiClose}
                      variant="ghost"
                      color="secondary"
                      shape="round"
                      aria-label={$t('cancel')}
                      type="button"
                      onclick={() => (editing = undefined)}
                    />
                  </div>
                </form>
              {:else}
                <div class="flex min-w-0 grow flex-col gap-1">
                  <Text fontWeight="medium" class="truncate">{suggestion.albumName}</Text>
                  <Text size="tiny" color="muted" class="truncate font-mono">{suggestion.folderPath}</Text>
                  <div class="flex flex-wrap gap-1">
                    {#each suggestion.reasons as reason, reasonIndex (reasonIndex)}
                      <Badge size="tiny" shape="round" leadingIcon={reasonIcons[reason.type]}>
                        {reasonLabel(reason)}
                      </Badge>
                    {/each}
                  </div>
                </div>
                <IconButton
                  icon={mdiCheck}
                  color="primary"
                  shape="round"
                  aria-label={$t('review_accept')}
                  disabled={!!sortingPath}
                  loading={sortingPath === suggestion.folderPath}
                  onclick={() => handleSort(suggestion.folderPath)}
                />
                <IconButton
                  icon={mdiImagePlusOutline}
                  variant="ghost"
                  color="secondary"
                  shape="round"
                  aria-label={$t('review_related_add')}
                  title={$t('review_related_add')}
                  disabled={!!sortingPath}
                  onclick={() => (relatedFolder = suggestion.folderPath)}
                />
                <IconButton
                  icon={mdiPencilOutline}
                  variant="ghost"
                  color="secondary"
                  shape="round"
                  aria-label={$t('edit')}
                  disabled={!!sortingPath}
                  onclick={() => startEditing(index, suggestion)}
                />
              {/if}
            </div>
          {/each}
        </section>

        <section class="flex flex-col gap-2">
          <Text fontWeight="semi-bold">{$t('review_series')}</Text>
          <Text size="small" color="muted">{$t('review_series_description')}</Text>
          {#if analysis.recurring && seriesName.trim() !== toSeriesName(analysis.recurring.title)}
            {@const recurring = analysis.recurring}
            <div>
              <Button
                size="tiny"
                variant="outline"
                leadingIcon={mdiCalendarSync}
                onclick={() => (seriesName = toSeriesName(recurring.title))}
              >
                {$t('review_series_recurring', { values: { title: recurring.title, count: recurring.count } })}
              </Button>
            </div>
          {/if}
          <form class="flex items-center gap-2" onsubmit={openSeries}>
            <div class="grow">
              <Input
                bind:value={seriesName}
                leadingIcon={mdiCalendarSync}
                placeholder={$t('review_series_name_placeholder')}
                aria-label={$t('review_series_name')}
              />
            </div>
            <Button type="submit" leadingIcon={mdiMagnify} disabled={!seriesName.trim() || !!sortingPath}>
              {$t('review_series_search')}
            </Button>
          </form>
        </section>

        {#if analysis.albums.length > 0}
          <section class="flex flex-col gap-2">
            <Text fontWeight="semi-bold">{$t('review_choose_album')}</Text>
            <Input
              bind:value={albumSearch}
              leadingIcon={mdiMagnify}
              placeholder={$t('review_search_albums')}
              aria-label={$t('review_search_albums')}
            />
            {#each albumRows as album (album.id)}
              <div class="flex items-center gap-3 rounded-xl border border-gray-200 px-3 py-2 dark:border-gray-700">
                <div class="flex min-w-0 grow flex-col">
                  <Text size="small" fontWeight="medium" class="truncate">{album.albumName}</Text>
                  <Text size="tiny" color="muted" class="truncate">
                    <span class="font-mono">{getAlbumTarget(album)}</span>
                    · {$t('review_photo_count', { values: { count: album.assetCount } })}
                    {#if album.startDate}
                      · {formatAlbumDates(album.startDate, album.endDate)}
                    {/if}
                  </Text>
                </div>
                {#if album.score > 0}
                  <Badge size="tiny" shape="round" color={album.score >= 0.35 ? 'primary' : 'secondary'}>
                    {$t('review_album_match', { values: { percent: Math.round(album.score * 100) } })}
                  </Badge>
                {/if}
                <IconButton
                  icon={mdiCheck}
                  color="primary"
                  shape="round"
                  size="small"
                  aria-label={$t('review_accept')}
                  disabled={!!sortingPath}
                  loading={sortingPath === getAlbumTarget(album)}
                  onclick={() => handleSort(getAlbumTarget(album))}
                />
                <IconButton
                  icon={mdiImagePlusOutline}
                  variant="ghost"
                  color="secondary"
                  shape="round"
                  size="small"
                  aria-label={$t('review_related_add')}
                  title={$t('review_related_add')}
                  disabled={!!sortingPath}
                  onclick={() => (relatedFolder = getAlbumTarget(album))}
                />
              </div>
            {:else}
              <Text size="small" color="muted">{$t('review_no_matching_albums')}</Text>
            {/each}
          </section>
        {/if}

        {#if analysis.calendarEvents.length > 0 || analysis.people.length > 0 || analysis.places.length > 0 || analysis.scenes.length > 0}
          <section class="grid gap-3 sm:grid-cols-2">
            {#if analysis.calendarEvents.length > 0}
              <div class="flex flex-col gap-1">
                <Text size="small" fontWeight="semi-bold">{$t('review_calendar_events')}</Text>
                {#each analysis.calendarEvents.slice(0, 5) as event, eventIndex (eventIndex)}
                  <Text size="small">
                    {event.title}
                    <span class="text-gray-500">
                      · {event.calendarName} · {$t('review_photo_count', { values: { count: event.count } })}
                    </span>
                  </Text>
                {/each}
              </div>
            {/if}
            {#if analysis.people.length > 0}
              <div class="flex flex-col gap-1">
                <Text size="small" fontWeight="semi-bold">{$t('people')}</Text>
                <div class="flex flex-wrap gap-1">
                  {#each analysis.people as person (person.label)}
                    <Badge size="tiny" shape="round">{person.label} · {person.count}</Badge>
                  {/each}
                </div>
              </div>
            {/if}
            {#if analysis.places.length > 0}
              <div class="flex flex-col gap-1">
                <Text size="small" fontWeight="semi-bold">{$t('places')}</Text>
                <div class="flex flex-wrap gap-1">
                  {#each analysis.places as place (place.label)}
                    <Badge size="tiny" shape="round">{place.label} · {place.count}</Badge>
                  {/each}
                </div>
              </div>
            {/if}
            {#if analysis.scenes.length > 0}
              <div class="flex flex-col gap-1">
                <Text size="small" fontWeight="semi-bold">{$t('review_scenes')}</Text>
                <div class="flex flex-wrap gap-1">
                  {#each analysis.scenes as scene (scene.label)}
                    <Badge size="tiny" shape="round">{scene.label} · {scene.count}%</Badge>
                  {/each}
                </div>
              </div>
            {/if}
          </section>
        {/if}

        {#if analysis.captions.length > 0}
          <details>
            <summary class="cursor-pointer">
              <Text size="small" fontWeight="semi-bold" class="inline">{$t('review_captions')}</Text>
            </summary>
            <ul class="mt-2 flex list-disc flex-col gap-1 ps-5">
              {#each analysis.captions as caption, captionIndex (captionIndex)}
                <li><Text size="small" color="muted">{caption}</Text></li>
              {/each}
            </ul>
          </details>
        {/if}
      </div>
    {/if}
  </ModalBody>
</Modal>
