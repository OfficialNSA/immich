import {
  Column,
  ForeignKeyColumn,
  Index,
  PrimaryGeneratedColumn,
  Table,
  type Generated,
  type Timestamp,
} from '@immich/sql-tools';
import { CalendarTable } from 'src/schema/tables/calendar.table.js';

@Table('calendar_event')
@Index({ name: 'calendar_event_startAt_endAt_idx', columns: ['startAt', 'endAt'] })
export class CalendarEventTable {
  @PrimaryGeneratedColumn()
  id!: Generated<string>;

  @ForeignKeyColumn(() => CalendarTable, { onDelete: 'CASCADE', onUpdate: 'CASCADE', nullable: false })
  calendarId!: string;

  @Column()
  title!: string;

  @Column({ type: 'text', nullable: true })
  location!: string | null;

  @Column({ type: 'timestamp with time zone' })
  startAt!: Timestamp;

  @Column({ type: 'timestamp with time zone' })
  endAt!: Timestamp;

  @Column({ type: 'boolean', default: false })
  isAllDay!: Generated<boolean>;
}
