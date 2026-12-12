<script lang="ts">
  import { createQuery, executeMutation } from '#lib/queries/client.ts';
  import { analyzeAssetsQuery, prepareAssetsMutation, sortAssetsMutation } from '#lib/queries/review.query.ts';
  import { ReviewReasonType, type ReviewReasonDto, type ReviewSuggestionDto } from '@immich/sdk';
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
    mdiCheck,
    mdiClose,
    mdiFolderOutline,
    mdiImageFilterHdr,
    mdiMapMarkerOutline,
    mdiPencilOutline,
    mdiRefresh,
    mdiTextBoxOutline,
  } from '@mdi/js';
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

  const reasonIcons: Record<ReviewReasonType, string> = {
    [ReviewReasonType.Existing]: mdiFolderOutline,
    [ReviewReasonType.Calendar]: mdiCalendarMonthOutline,
    [ReviewReasonType.People]: mdiAccountMultipleOutline,
    [ReviewReasonType.Place]: mdiMapMarkerOutline,
    [ReviewReasonType.Scene]: mdiImageFilterHdr,
    [ReviewReasonType.Caption]: mdiTextBoxOutline,
    [ReviewReasonType.Date]: mdiCalendarMonthOutline,
  };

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

  const reasonLabel = (reason: ReviewReasonDto) =>
    reason.type === ReviewReasonType.Existing ? $t('review_existing_folder') : reason.label;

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
    {#if query.isPending}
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
                <form class="flex grow items-center gap-3" onsubmit={submitEditing} onkeydown={cancelEditing}>
                  <div class="flex grow flex-col gap-2">
                    <Field label={$t('review_folder')}>
                      <Input bind:value={editing.parent} />
                    </Field>
                    <Field label={$t('name')}>
                      <Input bind:value={editing.name} autofocus />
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
