import { sql, type ExpressionBuilder, type Kysely } from 'kysely';
import { trim } from 'lodash-es';
import { InjectKysely } from 'nestjs-kysely';
import { DummyValue, GenerateSql } from 'src/decorators.js';
import { AssetFileType, AssetVisibility } from 'src/enum.js';
import { DB } from 'src/schema/index.js';
import { asUuid, escapeLikePattern, withExif } from 'src/utils/database.js';

export class ViewRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  @GenerateSql({ params: [DummyValue.UUID] })
  async getUniqueOriginalPaths(userId: string) {
    const results = await this.db
      .selectFrom('asset')
      .select((eb) => eb.fn<string>('substring', ['asset.originalPath', eb.val('^(.*/)[^/]*$')]).as('directoryPath'))
      .distinct()
      .where('ownerId', '=', asUuid(userId))
      .where('visibility', '=', AssetVisibility.Timeline)
      .where('deletedAt', 'is', null)
      .where('fileCreatedAt', 'is not', null)
      .where('fileModifiedAt', 'is not', null)
      .where('localDateTime', 'is not', null)
      .orderBy('directoryPath', 'asc')
      .execute();

    return results.map((row) => row.directoryPath.replaceAll(/\/$/g, ''));
  }

  @GenerateSql({ params: [DummyValue.UUID, DummyValue.STRING] })
  async getAssetsByOriginalPath(userId: string, partialPath: string) {
    const directory = trim(partialPath, '/');
    const prefix = escapeLikePattern(directory ? `/${directory}/` : '/');

    return this.db
      .selectFrom('asset')
      .selectAll('asset')
      .$call(withExif)
      .where('ownerId', '=', asUuid(userId))
      .where('visibility', '=', AssetVisibility.Timeline)
      .where('deletedAt', 'is', null)
      .where('fileCreatedAt', 'is not', null)
      .where('fileModifiedAt', 'is not', null)
      .where('localDateTime', 'is not', null)
      .where('originalPath', 'like', `${prefix}%`)
      .where('originalPath', 'not like', `${prefix}%/%`)
      .orderBy(
        (eb) => eb.fn('regexp_replace', ['asset.originalPath', eb.val('.*/(.+)'), eb.val(String.raw`\1`)]),
        'asc',
      )
      .execute();
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  async getExcludedFolders(userId: string) {
    const rows = await this.db
      .selectFrom('excluded_folder')
      .select('path')
      .where('ownerId', '=', asUuid(userId))
      .orderBy('path', 'asc')
      .execute();

    return rows.map(({ path }) => path);
  }

  async createExcludedFolder(userId: string, path: string) {
    await this.db
      .insertInto('excluded_folder')
      .values({ ownerId: userId, path })
      .onConflict((oc) => oc.columns(['ownerId', 'path']).doNothing())
      .execute();
  }

  @GenerateSql({ params: [DummyValue.UUID, DummyValue.STRING] })
  async deleteExcludedFolder(userId: string, path: string) {
    await this.db
      .deleteFrom('excluded_folder')
      .where('ownerId', '=', asUuid(userId))
      .where('path', '=', path)
      .execute();
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  async hideExcludedAssets(userId: string) {
    const rows = await this.db
      .with('excluded', (db) =>
        db
          .insertInto('asset_exclusion')
          .columns(['assetId', 'visibility'])
          .expression((eb) =>
            eb
              .selectFrom('asset')
              .select(['asset.id', 'asset.visibility'])
              .where('asset.ownerId', '=', asUuid(userId))
              .where('asset.visibility', '!=', sql.lit(AssetVisibility.Hidden))
              .where(isInExcludedFolder),
          )
          .onConflict((oc) => oc.column('assetId').doNothing())
          .returning('assetId'),
      )
      .updateTable('asset')
      .from('excluded')
      .set({ visibility: AssetVisibility.Hidden })
      .whereRef('asset.id', '=', 'excluded.assetId')
      .returning('asset.id')
      .execute();

    return rows.map(({ id }) => id);
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  restoreIncludedAssets(userId: string) {
    return this.db
      .with('restored', (db) =>
        db
          .deleteFrom('asset_exclusion')
          .using('asset')
          .whereRef('asset.id', '=', 'asset_exclusion.assetId')
          .where('asset.ownerId', '=', asUuid(userId))
          .where((eb) => eb.not(isInExcludedFolder(eb)))
          .returning(['asset_exclusion.assetId', 'asset_exclusion.visibility']),
      )
      .updateTable('asset')
      .from('restored')
      .set((eb) => ({
        visibility: eb
          .case()
          .when(
            eb.exists(
              eb
                .selectFrom('asset as still')
                .select(sql.lit(1).as('found'))
                .whereRef('still.livePhotoVideoId', '=', 'asset.id'),
            ),
          )
          .then(sql.lit(AssetVisibility.Hidden))
          .else(eb.ref('restored.visibility'))
          .end(),
      }))
      .whereRef('asset.id', '=', 'restored.assetId')
      .returning((eb) => [
        'asset.id',
        'asset.visibility',
        eb
          .exists(
            eb
              .selectFrom('asset_file')
              .select(sql.lit(1).as('found'))
              .whereRef('asset_file.assetId', '=', 'asset.id')
              .where('asset_file.type', '=', sql.lit(AssetFileType.Preview)),
          )
          .as('hasPreview'),
      ])
      .execute();
  }
}

const isInExcludedFolder = (eb: ExpressionBuilder<DB, 'asset'>) =>
  eb.exists(
    eb
      .selectFrom('excluded_folder')
      .select(sql.lit(1).as('found'))
      .whereRef('excluded_folder.ownerId', '=', 'asset.ownerId')
      .where(sql<boolean>`starts_with(asset."originalPath", excluded_folder."path" || '/')`),
  );
