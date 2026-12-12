<script lang="ts">
  import { createQuery } from '#lib/queries/client.ts';
  import { getQueueJobsQuery } from '#lib/queries/queue.query.ts';
  import { cancelQueueJobs } from '#lib/services/queue.service.ts';
  import { locale } from '#lib/stores/preferences.store.ts';
  import { QueueJobStatus, type QueueJobResponseDto, type QueueName } from '@immich/sdk';
  import { Button, Card, CardBody, CardHeader, CardTitle, Icon, IconButton, Text } from '@immich/ui';
  import {
    mdiAlertCircleOutline,
    mdiChevronDown,
    mdiChevronRight,
    mdiProgressClock,
    mdiStopCircleOutline,
  } from '@mdi/js';
  import { DateTime } from 'luxon';
  import { t } from 'svelte-i18n';
  import QueueJobLogs from './QueueJobLogs.svelte';

  type Props = {
    name: QueueName;
  };

  const { name }: Props = $props();

  type IdentifiedJob = QueueJobResponseDto & { id: string };

  const jobsQuery = createQuery(() => getQueueJobsQuery(name));

  const jobs = $derived((jobsQuery.data ?? []).filter((job): job is IdentifiedJob => !!job.id));
  const activeJobs = $derived(jobs.filter((job) => job.status === QueueJobStatus.Active));
  const failedJobs = $derived(
    jobs
      .filter((job) => job.status === QueueJobStatus.Failed)
      .toSorted((a, b) => (b.finishedOn ?? b.timestamp) - (a.finishedOn ?? a.timestamp)),
  );

  let expanded = $state(new Set<string>());

  const toggle = (id: string) => {
    const next = new Set(expanded);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    expanded = next;
  };

  const formatTime = (timestamp?: number) =>
    timestamp
      ? DateTime.fromMillis(timestamp).setLocale($locale).toLocaleString(DateTime.DATETIME_SHORT_WITH_SECONDS)
      : '';

  const formatRelative = (timestamp?: number) =>
    timestamp ? (DateTime.fromMillis(timestamp).setLocale($locale).toRelative() ?? '') : '';

  const sections = $derived([
    {
      key: 'active',
      title: $t('admin.active_jobs'),
      icon: mdiProgressClock,
      jobs: activeJobs,
      empty: $t('admin.no_active_jobs'),
      isActive: true,
    },
    {
      key: 'failed',
      title: $t('admin.failed_jobs'),
      icon: mdiAlertCircleOutline,
      jobs: failedJobs,
      empty: $t('admin.no_failed_jobs'),
      isActive: false,
    },
  ]);
</script>

{#each sections as section (section.key)}
  <Card color="secondary">
    <CardHeader>
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-primary">
          <Icon icon={section.icon} size="1.5rem" />
          <CardTitle>{section.title} ({section.jobs.length})</CardTitle>
        </div>
        {#if section.isActive && section.jobs.length > 0}
          <Button
            size="small"
            color="danger"
            variant="ghost"
            leadingIcon={mdiStopCircleOutline}
            onclick={() => cancelQueueJobs($t, name)}
          >
            {$t('admin.cancel_active_jobs')}
          </Button>
        {/if}
      </div>
    </CardHeader>
    <CardBody>
      {#if section.jobs.length === 0}
        <Text color="muted" size="small">{section.empty}</Text>
      {:else}
        <ul class="flex flex-col divide-y divide-light-200">
          {#each section.jobs as job (job.id)}
            <li class="py-2">
              <div class="flex items-center gap-2">
                <IconButton
                  icon={expanded.has(job.id) ? mdiChevronDown : mdiChevronRight}
                  size="small"
                  variant="ghost"
                  color="secondary"
                  aria-label={$t('logs')}
                  onclick={() => toggle(job.id)}
                />
                <button type="button" class="flex min-w-0 grow flex-col text-start" onclick={() => toggle(job.id)}>
                  <span class="flex flex-wrap items-baseline gap-x-2">
                    <span class="font-mono text-sm">{job.name}</span>
                    <span class="text-xs text-light-500">
                      {#if section.isActive}
                        {$t('admin.job_started', {
                          values: { time: formatRelative(job.processedOn ?? job.timestamp) },
                        })}
                      {:else}
                        {formatTime(job.finishedOn ?? job.timestamp)}
                      {/if}
                    </span>
                  </span>
                  {#if job.failedReason}
                    <span class="truncate text-sm text-danger" title={job.failedReason}>{job.failedReason}</span>
                  {/if}
                </button>
                {#if section.isActive}
                  <IconButton
                    icon={mdiStopCircleOutline}
                    size="small"
                    variant="ghost"
                    color="danger"
                    aria-label={$t('cancel')}
                    onclick={() => cancelQueueJobs($t, name, [job.id])}
                  />
                {/if}
              </div>
              {#if expanded.has(job.id)}
                <div class="mt-2 ps-10">
                  <QueueJobLogs {name} {job} isActive={section.isActive} />
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </CardBody>
  </Card>
{/each}
