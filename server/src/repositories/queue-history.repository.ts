import { Injectable } from '@nestjs/common';
import { Insertable, Kysely } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DummyValue, GenerateSql } from 'src/decorators.js';
import { QueueName } from 'src/enum.js';
import { DB } from 'src/schema/index.js';
import { QueueHistoryTable } from 'src/schema/tables/queue-history.table.js';

@Injectable()
export class QueueHistoryRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  @GenerateSql()
  getLatest() {
    return this.db
      .selectFrom('queue_history')
      .distinctOn('queueName')
      .selectAll()
      .orderBy('queueName')
      .orderBy('createdAt', 'desc')
      .execute();
  }

  @GenerateSql({ params: [DummyValue.STRING, DummyValue.DATE] })
  getSince(queueName: QueueName, since: Date) {
    const previous = this.db
      .selectFrom('queue_history')
      .selectAll()
      .where('queueName', '=', queueName)
      .where('createdAt', '<', since)
      .orderBy('createdAt', 'desc')
      .limit(1);

    const recent = this.db
      .selectFrom('queue_history')
      .selectAll()
      .where('queueName', '=', queueName)
      .where('createdAt', '>=', since);

    return this.db
      .selectFrom(previous.unionAll(recent).as('history'))
      .selectAll()
      .orderBy('createdAt', 'asc')
      .execute();
  }

  async create(items: Insertable<QueueHistoryTable>[]) {
    if (items.length === 0) {
      return;
    }

    await this.db
      .insertInto('queue_history')
      .values(items)
      .onConflict((oc) => oc.doNothing())
      .execute();
  }

  @GenerateSql({ params: [DummyValue.DATE] })
  async deleteOlderThan(cutoff: Date) {
    await this.db
      .deleteFrom('queue_history as history')
      .where('history.createdAt', '<', cutoff)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('queue_history as newer')
            .select('newer.queueName')
            .whereRef('newer.queueName', '=', 'history.queueName')
            .whereRef('newer.createdAt', '>', 'history.createdAt')
            .where('newer.createdAt', '<', cutoff),
        ),
      )
      .execute();
  }
}
