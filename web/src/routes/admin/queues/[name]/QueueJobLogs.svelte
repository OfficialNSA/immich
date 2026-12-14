<script lang="ts">
  import { createQuery } from '#lib/queries/client.ts';
  import { getQueueJobLogsQuery } from '#lib/queries/queue.query.ts';
  import type { QueueJobResponseDto, QueueName } from '@immich/sdk';
  import { LoadingSpinner, Text } from '@immich/ui';
  import { t } from 'svelte-i18n';

  type Props = {
    name: QueueName;
    job: QueueJobResponseDto & { id: string };
    isActive: boolean;
  };

  const { name, job, isActive }: Props = $props();

  const logsQuery = createQuery(() => getQueueJobLogsQuery(name, job.id, isActive));
  const logs = $derived(logsQuery.data?.logs ?? []);
</script>

<div class="flex flex-col gap-3">
  <div>
    <Text size="small" fontWeight="semi-bold">{$t('admin.job_data')}</Text>
    <pre class="mt-1 overflow-x-auto rounded-lg bg-light-100 p-3 text-xs dark:bg-light-50">{JSON.stringify(
        job.data,
        null,
        2,
      )}</pre>
  </div>

  <div>
    <Text size="small" fontWeight="semi-bold">{$t('logs')}</Text>
    {#if logsQuery.isPending}
      <LoadingSpinner />
    {:else if logs.length === 0}
      <Text size="small" color="muted">{$t('admin.job_no_logs')}</Text>
    {:else}
      <pre
        class="mt-1 max-h-80 overflow-auto rounded-lg bg-light-100 p-3 text-xs whitespace-pre-wrap dark:bg-light-50">{logs.join(
          '\n',
        )}</pre>
    {/if}
  </div>

  {#if job.stacktrace?.length}
    <div>
      <Text size="small" fontWeight="semi-bold">{$t('admin.job_stacktrace')}</Text>
      <pre
        class="mt-1 max-h-80 overflow-auto rounded-lg bg-light-100 p-3 text-xs whitespace-pre-wrap text-danger dark:bg-light-50">{job.stacktrace.join(
          '\n\n',
        )}</pre>
    </div>
  {/if}
</div>
