import { Column, ForeignKeyColumn, Table } from '@immich/sql-tools';
import { AssetTable } from 'src/schema/tables/asset.table.js';

@Table({ name: 'caption_search' })
export class CaptionSearchTable {
  @ForeignKeyColumn(() => AssetTable, { onDelete: 'CASCADE', onUpdate: 'CASCADE', primary: true })
  assetId!: string;

  @Column({ type: 'text' })
  text!: string;

  @Column({ type: 'vector', length: 384, storage: 'external', synchronize: false })
  embedding!: string;
}
