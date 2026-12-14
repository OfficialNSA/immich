<script lang="ts">
  import AdminPageLayout from '#lib/components/layouts/AdminPageLayout.svelte';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { QueueHistoryRange, getQueueQuery, getQueuesQuery } from '#lib/queries/queue.query.ts';
  import { Route } from '#lib/route.ts';
  import { asQueueItem, getQueueActions } from '#lib/services/queue.service.ts';
  import {
    Badge,
    Button,
    Card,
    CardBody,
    CardHeader,
    CardTitle,
    Container,
    Heading,
    Icon,
    MenuItemType,
    Text,
  } from '@immich/ui';
  import { mdiClockTimeTwoOutline } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import type { PageData } from './$types';
  import QueueGraph from './QueueGraph.svelte';
  import QueueJobs from './QueueJobs.svelte';

  type Props = {
    data: PageData;
  };

  const { data }: Props = $props();

  const queries = {
    queues: createPreloadedQuery(getQueuesQuery),
    queue: createPreloadedQuery(() => getQueueQuery(data.name)),
  };

  const queue = $derived(queries.queue.data);

  const { Pause, Resume, Empty, RemoveFailedJobs, CancelActive } = $derived(getQueueActions($t, queue));
  const item = $derived(asQueueItem($t, queue));

  let range = $state(QueueHistoryRange.Hour);

  const ranges = $derived([
    { value: QueueHistoryRange.FiveMinutes, label: $t('admin.queue_history_5m') },
    { value: QueueHistoryRange.Hour, label: $t('admin.queue_history_hour') },
    { value: QueueHistoryRange.Day, label: $t('admin.queue_history_day') },
    { value: QueueHistoryRange.Week, label: $t('admin.queue_history_week') },
    { value: QueueHistoryRange.Month, label: $t('admin.queue_history_month') },
    { value: QueueHistoryRange.Year, label: $t('admin.queue_history_year') },
  ]);
</script>

<AdminPageLayout
  breadcrumbs={[{ title: $t('admin.queues'), href: Route.queues() }, { title: item.title }]}
  actions={[Pause, Resume, Empty, CancelActive, MenuItemType.Divider, RemoveFailedJobs]}
>
  <div>
    <Container size="large" center>
      <div class="mt-4 mb-1 flex items-center gap-2">
        <Heading tag="h1" size="large">{item.title}</Heading>
        {#if queue.isPaused}
          <Badge color="warning">
            {$t('paused')}
          </Badge>
        {/if}
      </div>
      <Text color="muted" class="mb-4">{item.subtitle}</Text>

      <div class="mb-4 flex gap-1">
        <Badge>{$t('active_count', { values: { count: queue.statistics.active } })}</Badge>
        <Badge>{$t('waiting_count', { values: { count: queue.statistics.waiting } })}</Badge>
        {#if queue.statistics.failed > 0}
          <Badge color="danger">{$t('failed_count', { values: { count: queue.statistics.failed } })}</Badge>
        {/if}
      </div>

      <div class="mt-8">
        <Card color="secondary">
          <CardHeader>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 text-primary">
                <Icon icon={mdiClockTimeTwoOutline} size="1.5rem" />
                <CardTitle>{$t('admin.jobs_over_time')}</CardTitle>
              </div>
              <div class="flex flex-wrap gap-1">
                {#each ranges as option (option.value)}
                  <Button
                    size="small"
                    shape="round"
                    color={range === option.value ? 'primary' : 'secondary'}
                    variant={range === option.value ? 'filled' : 'ghost'}
                    onclick={() => (range = option.value)}
                  >
                    {option.label}
                  </Button>
                {/each}
              </div>
            </div>
          </CardHeader>
          <CardBody>
            {#key range}
              <QueueGraph {queue} {range} class="h-[300px]" />
            {/key}
          </CardBody>
        </Card>
      </div>

      <div class="mt-4 mb-8 flex flex-col gap-4">
        <QueueJobs name={queue.name} />
      </div>
    </Container>
  </div>
</AdminPageLayout>
