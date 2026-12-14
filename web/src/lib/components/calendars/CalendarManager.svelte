<script lang="ts">
  import {
    createCalendarMutation,
    deleteCalendarMutation,
    getCalendarsQuery,
    syncCalendarMutation,
  } from '#lib/queries/calendar.query.ts';
  import { createQuery, executeMutation } from '#lib/queries/client.ts';
  import { locale } from '#lib/stores/preferences.store.ts';
  import { type CalendarResponseDto } from '@immich/sdk';
  import { Button, Field, HelperText, IconButton, Input, Text } from '@immich/ui';
  import { mdiCalendarPlus, mdiDeleteOutline, mdiFileUploadOutline, mdiRefresh } from '@mdi/js';
  import { t } from 'svelte-i18n';

  const query = createQuery(getCalendarsQuery);
  const calendars = $derived(query.data ?? []);

  let name = $state('');
  let url = $state('');
  let file = $state<File>();
  let fileInput = $state<HTMLInputElement>();
  let busy = $state(false);

  const canAdd = $derived(!!name.trim() && (!!url.trim() || !!file) && !busy);

  const describe = (calendar: CalendarResponseDto) => {
    const synced = calendar.syncedAt
      ? new Date(calendar.syncedAt).toLocaleString($locale, { dateStyle: 'medium', timeStyle: 'short' })
      : '–';
    return $t('calendar_summary', { values: { count: calendar.eventCount, synced } });
  };

  const onFileChange = (event: Event) => {
    file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (file && !name.trim()) {
      name = file.name.replace(/\.ics$/i, '');
    }
    if (file) {
      url = '';
    }
  };

  const reset = () => {
    name = '';
    url = '';
    file = undefined;
    if (fileInput) {
      fileInput.value = '';
    }
  };

  const handleAdd = async () => {
    busy = true;
    try {
      const ics = file ? await file.text() : undefined;
      await executeMutation(
        createCalendarMutation,
        [{ calendarCreateDto: { name: name.trim(), ...(ics ? { ics } : { url: url.trim() }) } }],
        { onSuccess: reset },
      );
    } finally {
      busy = false;
    }
  };
</script>

<div class="flex flex-col gap-4">
  {#if calendars.length > 0}
    <ul class="flex flex-col gap-2">
      {#each calendars as calendar (calendar.id)}
        <li class="flex items-center gap-3 rounded-xl border border-gray-200 p-3 dark:border-gray-700">
          <div class="flex min-w-0 grow flex-col">
            <Text fontWeight="medium" class="truncate">{calendar.name}</Text>
            <Text size="tiny" color="muted" class="truncate">
              {calendar.url ? $t('calendar_source_url') : $t('calendar_source_file')} · {describe(calendar)}
            </Text>
            {#if calendar.syncError}
              <Text size="tiny" color="danger">{calendar.syncError}</Text>
            {/if}
          </div>
          {#if calendar.url}
            <IconButton
              icon={mdiRefresh}
              variant="ghost"
              color="secondary"
              shape="round"
              aria-label={$t('refresh')}
              onclick={() => executeMutation(syncCalendarMutation, [{ id: calendar.id }])}
            />
          {/if}
          <IconButton
            icon={mdiDeleteOutline}
            variant="ghost"
            color="danger"
            shape="round"
            aria-label={$t('delete')}
            onclick={() => executeMutation(deleteCalendarMutation, [{ id: calendar.id }])}
          />
        </li>
      {/each}
    </ul>
  {:else}
    <Text size="small" color="muted">{$t('calendar_none')}</Text>
  {/if}

  <div class="flex flex-col gap-3 rounded-xl bg-subtle p-3">
    <Field label={$t('name')} required>
      <Input bind:value={name} />
    </Field>
    <Field label={$t('calendar_url')} disabled={!!file}>
      <Input bind:value={url} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" />
      <HelperText>{$t('calendar_url_description')}</HelperText>
    </Field>
    <div class="flex flex-wrap items-center gap-2">
      <input bind:this={fileInput} type="file" accept=".ics,text/calendar" class="hidden" onchange={onFileChange} />
      <Button size="small" variant="outline" leadingIcon={mdiFileUploadOutline} onclick={() => fileInput?.click()}>
        {$t('calendar_choose_file')}
      </Button>
      {#if file}
        <Text size="small">{file.name}</Text>
      {/if}
    </div>
    <div class="flex justify-end">
      <Button size="small" leadingIcon={mdiCalendarPlus} disabled={!canAdd} loading={busy} onclick={handleAdd}>
        {$t('calendar_add')}
      </Button>
    </div>
  </div>
</div>
