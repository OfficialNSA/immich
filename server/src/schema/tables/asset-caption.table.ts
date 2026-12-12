import { Column, ForeignKeyColumn, Table } from '@immich/sql-tools';
import { AssetTable } from 'src/schema/tables/asset.table.js';
import type { CaptionPhrase } from 'src/utils/caption.js';

@Table('asset_caption')
export class AssetCaptionTable {
  @ForeignKeyColumn(() => AssetTable, { onDelete: 'CASCADE', onUpdate: 'CASCADE', primary: true })
  assetId!: string;

  @Column({ type: 'text' })
  caption!: string;

  @Column({ type: 'jsonb', nullable: true })
  phrases!: CaptionPhrase[] | null;
}
