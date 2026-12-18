import { CreateDateColumn, ForeignKeyColumn, PrimaryColumn, Table, Timestamp, type Generated } from '@immich/sql-tools';
import { UserTable } from 'src/schema/tables/user.table.js';

@Table('excluded_folder')
export class ExcludedFolderTable {
  @ForeignKeyColumn(() => UserTable, { onDelete: 'CASCADE', onUpdate: 'CASCADE', primary: true })
  ownerId!: string;

  @PrimaryColumn({ type: 'text' })
  path!: string;

  @CreateDateColumn()
  createdAt!: Generated<Timestamp>;
}
