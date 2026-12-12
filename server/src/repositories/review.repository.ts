import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { jsonArrayFrom } from 'kysely/helpers/postgres';
import { InjectKysely } from 'nestjs-kysely';
import { ChunkedArray, DummyValue, GenerateSql } from 'src/decorators.js';
import { AssetFileType } from 'src/enum.js';
import { DB } from 'src/schema/index.js';
import { anyUuid } from 'src/utils/database.js';

@Injectable()
export class ReviewRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  async addIgnoredFiles(paths: string[]) {
    if (paths.length === 0) {
      return;
    }

    await this.db
      .insertInto('ignored_file')
      .values(paths.map((path) => ({ path })))
      .onConflict((oc) => oc.column('path').doNothing())
      .execute();
  }

  @GenerateSql({ params: [[DummyValue.STRING]] })
  @ChunkedArray()
  async getIgnoredFiles(paths: string[]) {
    if (paths.length === 0) {
      return [];
    }

    const rows = await this.db.selectFrom('ignored_file').select('path').where('path', 'in', paths).execute();
    return rows.map(({ path }) => path);
  }

  @GenerateSql({ params: [[DummyValue.UUID]] })
  @ChunkedArray()
  getAssetsForAnalysis(ids: string[]) {
    if (ids.length === 0) {
      return Promise.resolve([]);
    }

    return this.db
      .selectFrom('asset')
      .leftJoin('asset_exif', 'asset_exif.assetId', 'asset.id')
      .leftJoin('smart_search', 'smart_search.assetId', 'asset.id')
      .leftJoin('asset_caption', 'asset_caption.assetId', 'asset.id')
      .leftJoin('asset_job_status', 'asset_job_status.assetId', 'asset.id')
      .select([
        'asset.id',
        'asset.ownerId',
        'asset.fileCreatedAt',
        'asset.localDateTime',
        'asset_exif.city',
        'asset_exif.state',
        'asset_exif.country',
        'asset_caption.caption',
        'asset_job_status.facesRecognizedAt',
      ])
      .select(sql<string | null>`smart_search.embedding::text`.as('embedding'))
      .select((eb) =>
        eb
          .exists(
            eb
              .selectFrom('asset_file')
              .whereRef('asset_file.assetId', '=', 'asset.id')
              .where('asset_file.type', '=', AssetFileType.Preview),
          )
          .as('hasPreview'),
      )
      .select((eb) =>
        jsonArrayFrom(
          eb
            .selectFrom('asset_face')
            .innerJoin('person', 'person.personGroupId', 'asset_face.personGroupId')
            .select(['person.personGroupId as id', 'person.name'])
            .whereRef('asset_face.assetId', '=', 'asset.id')
            .whereRef('person.ownerId', '=', 'asset.ownerId')
            .where('asset_face.deletedAt', 'is', null)
            .where('asset_face.isVisible', 'is', true)
            .where('person.isHidden', 'is', false)
            .where('person.name', '!=', ''),
        ).as('people'),
      )
      .where('asset.id', '=', anyUuid(ids))
      .where('asset.deletedAt', 'is', null)
      .execute();
  }
}
