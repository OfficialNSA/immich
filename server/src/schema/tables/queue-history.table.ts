import { Column, PrimaryColumn, Table, type Timestamp } from '@immich/sql-tools';
import { QueueName } from 'src/enum.js';

@Table('queue_history')
export class QueueHistoryTable {
  @PrimaryColumn({ type: 'character varying' })
  queueName!: QueueName;

  @PrimaryColumn({ type: 'timestamp with time zone' })
  createdAt!: Timestamp;

  @Column({ type: 'integer' })
  active!: number;

  @Column({ type: 'integer' })
  waiting!: number;

  @Column({ type: 'integer' })
  delayed!: number;

  @Column({ type: 'integer' })
  failed!: number;

  @Column({ type: 'boolean' })
  isPaused!: boolean;
}
