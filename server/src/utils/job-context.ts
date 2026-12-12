import { AsyncLocalStorage } from 'node:async_hooks';

type JobContext = {
  signal: AbortSignal;
  log: (line: string) => void;
};

export class JobCancelledError extends Error {
  constructor(reason?: unknown) {
    super(typeof reason === 'string' && reason ? reason : 'Job cancelled');
    this.name = 'JobCancelledError';
  }
}

const storage = new AsyncLocalStorage<JobContext>();

export const runInJobContext = <T>(context: JobContext, callback: () => T) => storage.run(context, callback);

export const getJobSignal = () => storage.getStore()?.signal;

export const appendJobLog = (line: string) => storage.getStore()?.log(line);

export const throwIfJobCancelled = () => {
  const signal = getJobSignal();
  if (signal?.aborted) {
    throw new JobCancelledError(signal.reason);
  }
};

export const raceJobCancellation = <T>(promise: Promise<T>): Promise<T> => {
  const signal = getJobSignal();
  if (!signal) {
    return promise;
  }

  throwIfJobCancelled();

  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      signal.addEventListener('abort', () => reject(new JobCancelledError(signal.reason)), { once: true }),
    ),
  ]);
};
