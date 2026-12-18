import { Column, ForeignKeyColumn, Table } from '@immich/sql-tools';
import { AssetVisibility } from 'src/enum.js';
import { asset_visibility_enum } from 'src/schema/enums.js';
import { AssetTable } from 'src/schema/tables/asset.table.js';

@Table('asset_exclusion')
export class AssetExclusionTable {
  @ForeignKeyColumn(() => AssetTable, { onDelete: 'CASCADE', onUpdate: 'CASCADE', primary: true })
  assetId!: string;

  @Column({ enum: asset_visibility_enum })
  visibility!: AssetVisibility;
}
