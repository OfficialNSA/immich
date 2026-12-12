import { asMutation, queryClient } from '#lib/queries/client.ts';
import { QueryKeys } from '#lib/queries/query-keys.ts';
import type { QueueSnapshot } from '#lib/types.ts';
import {
  ManualJobName,
  QueueCommand,
  QueueJobStatus,
  QueueName,
  cancelQueueJobs,
  createJob,
  emptyQueue,
  getQueueHistory,
  getQueueJobLogs,
  getQueueJobs,
  getQueues,
  getQueuesLegacy,
  runQueueCommandLegacy,
  updateQueue,
  type QueueResponseDto,
} from '@immich/sdk';
import {
  mutationOptions,
  queryOptions,
  skipToken,
  type MutationFilters,
  type MutationMeta,
} from '@tanstack/svelte-query';

const QUEUE_SNAPSHOT_LIMIT = 110;

export enum QueueHistoryRange {
  FiveMinutes = '5m',
  Hour = '1h',
  Day = '1d',
  Week = '1w',
  Month = '1mo',
  Year = '1y',
}

const MINUTE = 60 * 1000;

export const queueHistoryRangeMs: Record<QueueHistoryRange, number> = {
  [QueueHistoryRange.FiveMinutes]: 5 * MINUTE,
  [QueueHistoryRange.Hour]: 60 * MINUTE,
  [QueueHistoryRange.Day]: 24 * 60 * MINUTE,
  [QueueHistoryRange.Week]: 7 * 24 * 60 * MINUTE,
  [QueueHistoryRange.Month]: 30 * 24 * 60 * MINUTE,
  [QueueHistoryRange.Year]: 365 * 24 * 60 * MINUTE,
};

const findOrFail = (queues: QueueResponseDto[], name: QueueName) => {
  const queue = queues.find((queue) => queue.name === name);
  if (!queue) {
    throw new Error(`Queue ${name} not found`);
  }
  return queue;
};

export const getQueuesQuery = () =>
  queryOptions({
    queryKey: QueryKeys.queues(),
    queryFn: async ({ signal }) => {
      const queues = await getQueues({ signal });
      queryClient.setQueryData(getQueueSnapshotsQuery().queryKey, (snapshots = []) =>
        [...snapshots, { timestamp: Date.now(), snapshot: queues }].slice(-QUEUE_SNAPSHOT_LIMIT),
      );
      return queues;
    },
    refetchInterval: 3000,
  });

export const getQueueSnapshotsQuery = () =>
  queryOptions({
    queryKey: QueryKeys.queueSnapshots(),
    queryFn: skipToken,
    initialData: [] as QueueSnapshot[],
    staleTime: Infinity,
    gcTime: Infinity,
  });

export const getQueuesLegacyQuery = () =>
  queryOptions({
    queryKey: QueryKeys.jobs(),
    queryFn: ({ signal }) => getQueuesLegacy({ signal }),
    refetchInterval: 2000,
  });

export const getQueueQuery = (name: QueueName) =>
  queryOptions({
    ...getQueuesQuery(),
    select: (queues) => findOrFail(queues, name),
  });

export const getQueueHistoryQuery = (name: QueueName, range: QueueHistoryRange) =>
  queryOptions({
    queryKey: [...QueryKeys.queues(), name, 'history', range],
    queryFn: ({ signal }) =>
      getQueueHistory({ name, $from: new Date(Date.now() - queueHistoryRangeMs[range]).toISOString() }, { signal }),
    refetchInterval: 60_000,
  });

export const getQueueJobsQuery = (name: QueueName) =>
  queryOptions({
    queryKey: [...QueryKeys.queues(), name, 'jobs'],
    queryFn: ({ signal }) =>
      getQueueJobs({ name, status: [QueueJobStatus.Active, QueueJobStatus.Failed], limit: 100 }, { signal }),
    refetchInterval: 3000,
  });

export const getQueueJobLogsQuery = (name: QueueName, id: string, isActive: boolean) =>
  queryOptions({
    queryKey: [...QueryKeys.queues(), name, 'jobs', id, 'logs'],
    queryFn: ({ signal }) => getQueueJobLogs({ name, id }, { signal }),
    refetchInterval: isActive ? 3000 : false,
  });

const invalidateQueues = () => queryClient.invalidateQueries({ queryKey: QueryKeys.queues() });

export const cancelQueueJobsMutation = () => asMutation(cancelQueueJobs, { onSuccess: invalidateQueues });

export const updateQueueMutation = () =>
  asMutation(updateQueue, {
    onSuccess: (queue) =>
      queryClient.setQueryData(getQueuesQuery().queryKey, (queues) =>
        queues?.map((item) => (item.name === queue.name ? queue : item)),
      ),
  });

export const emptyQueueMutation = (meta?: MutationMeta) =>
  asMutation(emptyQueue, { onSuccess: invalidateQueues, meta });

export const runQueueCommandLegacyMutation = () => asMutation(runQueueCommandLegacy, { onSuccess: invalidateQueues });

export const scanAllLibrariesMutation = () =>
  mutationOptions({
    mutationFn: () =>
      runQueueCommandLegacy({ name: QueueName.Library, queueCommandDto: { command: QueueCommand.Start } }),
    meta: {
      success: { toast: { color: 'info', description: 'admin.refreshing_all_libraries' } },
      error: { toast: 'errors.unable_to_scan_libraries' },
    },
  });

const createJobMutationKey = ['jobs', 'create'];

export const isCreatingJob = (name: ManualJobName): MutationFilters => ({
  mutationKey: createJobMutationKey,
  predicate: ({ state }) => {
    const [{ jobCreateDto }] = state.variables as Parameters<typeof createJob>;
    return jobCreateDto.name === name;
  },
});

export const createJobMutation = (meta?: MutationMeta) =>
  asMutation(createJob, {
    mutationKey: createJobMutationKey,
    meta: meta ?? { success: { toast: 'admin.job_created' }, error: { toast: 'errors.unable_to_submit_job' } },
  });
