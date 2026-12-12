import { CreateDateColumn, PrimaryColumn, Table, Timestamp, type Generated } from '@immich/sql-tools';

@Table('ignored_file')
export class IgnoredFileTable {
  @PrimaryColumn({ type: 'text' })
  path!: string;

  @CreateDateColumn()
  createdAt!: Generated<Timestamp>;
}
