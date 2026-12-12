import { Injectable } from '@nestjs/common';
import { ExpressionBuilder, Kysely, sql } from 'kysely';
import { jsonArrayFrom } from 'kysely/helpers/postgres';
import { InjectKysely } from 'nestjs-kysely';
import { ChunkedArray, DummyValue, GenerateSql } from 'src/decorators.js';
import { AssetFileType, AssetVisibility } from 'src/enum.js';
import { DB } from 'src/schema/index.js';
import type { CaptionFace, CaptionPhrase } from 'src/utils/caption.js';
import { anyUuid, asUuid } from 'src/utils/database.js';

const withFaces = (eb: ExpressionBuilder<DB, 'asset_caption' | 'asset'>) =>
  jsonArrayFrom(
    eb
      .selectFrom('asset_face')
      .leftJoin('person', (join) =>
        join
          .onRef('person.personGroupId', '=', 'asset_face.personGroupId')
          .onRef('person.ownerId', '=', 'asset.ownerId')
          .on('person.isHidden', '=', false),
      )
      .select([
        sql<string | null>`nullif(person.name, '')`.as('name'),
        sql<number>`asset_face."boundingBoxX1"::float / nullif(asset_face."imageWidth", 0)`.as('x1'),
        sql<number>`asset_face."boundingBoxY1"::float / nullif(asset_face."imageHeight", 0)`.as('y1'),
        sql<number>`asset_face."boundingBoxX2"::float / nullif(asset_face."imageWidth", 0)`.as('x2'),
        sql<number>`asset_face."boundingBoxY2"::float / nullif(asset_face."imageHeight", 0)`.as('y2'),
      ])
      .whereRef('asset_face.assetId', '=', 'asset.id')
      .where('asset_face.deletedAt', 'is', null)
      .where('asset_face.isVisible', 'is', true),
  ).$castTo<CaptionFace[]>();

@Injectable()
export class CaptionRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  @GenerateSql({ params: [[DummyValue.UUID]] })
  @ChunkedArray()
  getForRender(assetIds: string[]) {
    if (assetIds.length === 0) {
      return Promise.resolve([]);
    }

    return this.db
      .selectFrom('asset_caption')
      .innerJoin('asset', 'asset.id', 'asset_caption.assetId')
      .select(['asset_caption.assetId', 'asset_caption.caption', 'asset_caption.phrases'])
      .select((eb) => withFaces(eb).as('faces'))
      .where('asset_caption.assetId', '=', anyUuid(assetIds))
      .execute();
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  getSearchText(assetId: string) {
    return this.db
      .selectFrom('caption_search')
      .select('text')
      .where('assetId', '=', asUuid(assetId))
      .executeTakeFirst();
  }

  async upsertCaption(assetId: string, caption: string, phrases: CaptionPhrase[]) {
    await this.db
      .insertInto('asset_caption')
      .values({ assetId, caption, phrases })
      .onConflict((oc) => oc.column('assetId').doUpdateSet({ caption, phrases }))
      .execute();
  }

  async upsertSearch(assetId: string, text: string, embedding: string) {
    await this.db
      .insertInto('caption_search')
      .values({ assetId, text, embedding })
      .onConflict((oc) => oc.column('assetId').doUpdateSet({ text, embedding }))
      .execute();
  }

  @GenerateSql({ params: [], stream: true })
  streamForCaption(force?: boolean) {
    return this.db
      .selectFrom('asset')
      .leftJoin('asset_caption', 'asset_caption.assetId', 'asset.id')
      .select(['asset.id', 'asset_caption.caption'])
      .where('asset.visibility', '!=', AssetVisibility.Hidden)
      .where('asset.deletedAt', 'is', null)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('asset_file')
            .whereRef('asset_file.assetId', '=', 'asset.id')
            .where('asset_file.type', '=', AssetFileType.Preview),
        ),
      )
      .$if(!force, (qb) => qb.where('asset_caption.phrases', 'is', null))
      .stream();
  }

  @GenerateSql({ params: [DummyValue.UUID], stream: true })
  streamForCaptionSearch(personGroupId?: string) {
    return this.db
      .selectFrom('asset_caption')
      .select('asset_caption.assetId as id')
      .$if(!!personGroupId, (qb) =>
        qb.where((eb) =>
          eb.exists(
            eb
              .selectFrom('asset_face')
              .whereRef('asset_face.assetId', '=', 'asset_caption.assetId')
              .where('asset_face.personGroupId', '=', asUuid(personGroupId!)),
          ),
        ),
      )
      .stream();
  }

  @GenerateSql({ params: [[DummyValue.UUID]] })
  @ChunkedArray()
  async getAssetIdsForFaces(faceIds: string[]) {
    if (faceIds.length === 0) {
      return [];
    }

    const rows = await this.db
      .selectFrom('asset_face')
      .select('assetId')
      .distinct()
      .where('id', '=', anyUuid(faceIds))
      .execute();
    return rows.map(({ assetId }) => assetId);
  }

  async deleteAllCaptions() {
    await this.db.deleteFrom('asset_caption').execute();
    await this.db.deleteFrom('caption_search').execute();
  }
}
