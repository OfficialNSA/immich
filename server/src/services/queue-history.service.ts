import { Injectable } from '@nestjs/common';
import { OnEvent } from 'src/decorators.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { QueueHistoryResponseDto, QueueHistorySearchDto } from 'src/dtos/queue.dto.js';
import { CronJob, DatabaseLock, ImmichWorker, QueueName } from 'src/enum.js';
import { BaseService } from 'src/services/base.service.js';
import { handlePromiseError } from 'src/utils/misc.js';

const QUEUE_HISTORY_CRON = '*/5 * * * *';
const QUEUE_HISTORY_RETENTION_DAYS = 400;

type QueueHistoryValues = Omit<QueueHistoryResponseDto, 'createdAt'>;

const isSameValues = (a: QueueHistoryValues, b: QueueHistoryValues) =>
  a.active === b.active &&
  a.waiting === b.waiting &&
  a.delayed === b.delayed &&
  a.failed === b.failed &&
  a.isPaused === b.isPaused;

@Injectable()
export class QueueHistoryService extends BaseService {
  private latest?: Map<QueueName, QueueHistoryValues>;

  @OnEvent({ name: 'AppBootstrap', workers: [ImmichWorker.Api] })
  async onBootstrap() {
    const hasLock = await this.databaseRepository.tryLock(DatabaseLock.QueueHistory);
    if (!hasLock) {
      return;
    }

    this.cronRepository.create({
      name: CronJob.QueueHistory,
      expression: QUEUE_HISTORY_CRON,
      start: true,
      onTick: () => handlePromiseError(this.recordHistory(), this.logger),
    });

    handlePromiseError(this.recordHistory(), this.logger);
  }

  async getHistory(
    auth: AuthDto,
    name: QueueName,
    { from }: QueueHistorySearchDto,
  ): Promise<QueueHistoryResponseDto[]> {
    const rows = await this.queueHistoryRepository.getSince(name, from);
    return rows.map(({ createdAt, active, waiting, delayed, failed, isPaused }) => ({
      createdAt: new Date(createdAt),
      active,
      waiting,
      delayed,
      failed,
      isPaused,
    }));
  }

  async recordHistory() {
    const latest = await this.getLatest();
    const createdAt = new Date();
    const changes = [];

    for (const queueName of Object.values(QueueName)) {
      const [counts, isPaused] = await Promise.all([
        this.jobRepository.getJobCounts(queueName),
        this.jobRepository.isPaused(queueName),
      ]);
      const values = {
        active: counts.active,
        waiting: counts.waiting,
        delayed: counts.delayed,
        failed: counts.failed,
        isPaused,
      };

      const previous = latest.get(queueName);
      if (previous && isSameValues(previous, values)) {
        continue;
      }

      changes.push({ queueName, createdAt, ...values });
      latest.set(queueName, values);
    }

    await this.queueHistoryRepository.create(changes);

    if (createdAt.getHours() === 0 && createdAt.getMinutes() < 5) {
      const cutoff = new Date(createdAt.getTime() - QUEUE_HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000);
      await this.queueHistoryRepository.deleteOlderThan(cutoff);
    }
  }

  private async getLatest() {
    if (!this.latest) {
      const rows = await this.queueHistoryRepository.getLatest();
      this.latest = new Map(
        rows.map(({ queueName, active, waiting, delayed, failed, isPaused }) => [
          queueName,
          { active, waiting, delayed, failed, isPaused },
        ]),
      );
    }

    return this.latest;
  }
}
