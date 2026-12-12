<script lang="ts">
  import { cleanClass } from '#lib';
  import { createQuery } from '#lib/queries/client.ts';
  import {
    QueueHistoryRange,
    getQueueHistoryQuery,
    getQueueSnapshotsQuery,
    queueHistoryRangeMs,
  } from '#lib/queries/queue.query.ts';
  import type { QueueSnapshot } from '#lib/types.ts';
  import type { QueueHistoryResponseDto, QueueResponseDto } from '@immich/sdk';
  import { LoadingSpinner, Theme, themeManager } from '@immich/ui';
  import { DateTime } from 'luxon';
  import { onDestroy, onMount } from 'svelte';
  import { t } from 'svelte-i18n';
  import uPlot, { type AlignedData, type Axis } from 'uplot';
  import 'uplot/dist/uPlot.min.css';

  type Props = {
    queue: QueueResponseDto;
    range: QueueHistoryRange;
    class?: string;
  };

  const { queue, range, class: className }: Props = $props();

  type Point = { timestamp: number; failed: number; active: number; waiting: number };

  const colors = {
    failed: '#d94a4a',
    active: '#4250af',
    waiting: '#1075db',
  };

  const axisFormats: Record<QueueHistoryRange, string> = {
    [QueueHistoryRange.FiveMinutes]: 'HH:mm:ss',
    [QueueHistoryRange.Hour]: 'HH:mm',
    [QueueHistoryRange.Day]: 'HH:mm',
    [QueueHistoryRange.Week]: 'ccc HH:mm',
    [QueueHistoryRange.Month]: 'dd.MM.',
    [QueueHistoryRange.Year]: 'MMM yy',
  };

  const historyQuery = createQuery(() => getQueueHistoryQuery(queue.name, range));
  const snapshotsQuery = createQuery(getQueueSnapshotsQuery);

  const fromHistory = (items: QueueHistoryResponseDto[]): Point[] =>
    items.map(({ createdAt, failed, active, waiting, delayed }) => ({
      timestamp: new Date(createdAt).getTime(),
      failed,
      active,
      waiting: waiting + delayed,
    }));

  const fromSnapshots = (snapshots: QueueSnapshot[]): Point[] =>
    snapshots.flatMap(({ timestamp, snapshot }) => {
      const statistics = snapshot?.find(({ name }) => name === queue.name)?.statistics;
      return statistics
        ? [
            {
              timestamp,
              failed: statistics.failed,
              active: statistics.active,
              waiting: statistics.waiting + statistics.delayed,
            },
          ]
        : [];
    });

  const toAlignedData = (points: Point[], start: number, now: number) => {
    const data: [number[], number[], number[], number[]] = [[], [], [], []];
    for (const point of points) {
      data[0].push(Math.max(point.timestamp, start));
      data[1].push(point.failed);
      data[2].push(point.active);
      data[3].push(point.waiting);
    }

    data[0].push(now);
    data[1].push(queue.statistics.failed);
    data[2].push(queue.statistics.active);
    data[3].push(queue.statistics.waiting + queue.statistics.delayed);

    return data;
  };

  const buildData = (now: number) => {
    const start = now - queueHistoryRangeMs[range];
    const history = fromHistory(historyQuery.data ?? []);
    const lastHistory = history.at(-1)?.timestamp ?? 0;
    const live = fromSnapshots(snapshotsQuery.data).filter(
      ({ timestamp }) => timestamp > lastHistory && timestamp >= start,
    );
    return { start, data: toAlignedData([...history, ...live], start, now) };
  };

  let chartElement: HTMLDivElement | undefined = $state();
  let isDark = $derived(themeManager.value === Theme.Dark);
  let plot: uPlot | undefined;
  let frame: number | undefined;

  const axisOptions: Axis = {
    stroke: () => (isDark ? '#ccc' : 'black'),
    ticks: {
      show: false,
      stroke: () => (isDark ? '#444' : '#ddd'),
    },
    grid: {
      show: true,
      stroke: () => (isDark ? '#444' : '#ddd'),
    },
  };

  const seriesOptions: uPlot.Series = {
    spanGaps: true,
    points: {
      show: false,
    },
    width: 2,
    pxAlign: 0,
    paths: uPlot.paths.stepped?.({ align: 1 }),
  };

  const options: uPlot.Options = {
    legend: {
      show: false,
    },
    cursor: {
      show: false,
      lock: true,
      drag: {
        setScale: false,
      },
    },
    width: 200,
    height: 200,
    ms: 1,
    pxAlign: 0,
    scales: {
      y: {
        distr: 1,
        range: (_plot, _min, max) => [0, Math.max(1, Math.ceil(max * 1.1))],
      },
    },
    series: [
      {},
      { stroke: colors.failed, ...seriesOptions },
      { stroke: colors.active, ...seriesOptions },
      { stroke: colors.waiting, ...seriesOptions },
    ],
    axes: [
      {
        ...axisOptions,
        size: 40,
        ticks: { show: true },
        values: (_plot, values) =>
          values.map((value) => (value ? DateTime.fromMillis(value).toFormat(axisFormats[range]) : '')),
      },
      {
        ...axisOptions,
        size: 60,
      },
    ],
  };

  const onThemeChange = () => plot?.redraw(false);

  $effect(() => themeManager.value && onThemeChange());

  const update = () => {
    if (plot && chartElement) {
      const now = Date.now();
      const { start, data } = buildData(now);
      plot.setData(data as AlignedData, false);
      plot.setScale('x', { min: start, max: now });
      plot.setSize({ width: chartElement.clientWidth, height: chartElement.clientHeight });
    }

    frame = requestAnimationFrame(update);
  };

  onMount(() => {
    plot = new uPlot(options, buildData(Date.now()).data as AlignedData, chartElement);
    frame = requestAnimationFrame(update);
  });

  onDestroy(() => {
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
    }
    plot?.destroy();
  });
</script>

<div class="flex flex-col gap-2">
  <div class={cleanClass('relative w-full', className)} bind:this={chartElement}>
    {#if historyQuery.isPending}
      <div class="absolute inset-0 flex items-center justify-center">
        <LoadingSpinner size="giant" />
      </div>
    {/if}
  </div>
  <div class="flex gap-4 text-sm">
    {#each [{ color: colors.active, label: $t('active') }, { color: colors.waiting, label: $t('waiting') }, { color: colors.failed, label: $t('failed') }] as { color, label } (label)}
      <span class="flex items-center gap-1">
        <span class="inline-block h-0.5 w-4" style:background-color={color}></span>
        {label}
      </span>
    {/each}
  </div>
</div>
