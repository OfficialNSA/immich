import { Injectable } from '@nestjs/common';
import { Kysely, NotNull, sql } from 'kysely';
import { jsonArrayFrom } from 'kysely/helpers/postgres';
import { InjectKysely } from 'nestjs-kysely';
import { ChunkedArray, DummyValue, GenerateSql } from 'src/decorators.js';
import { AssetFileType, AssetVisibility } from 'src/enum.js';
import { DB } from 'src/schema/index.js';
import { anyUuid, asUuid, escapeLikePattern, withExif, withSortedFilter } from 'src/utils/database.js';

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
        'asset_exif.latitude',
        'asset_exif.longitude',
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

  @GenerateSql({ params: [[DummyValue.UUID]] })
  getMainAlbumMatches(ids: string[]) {
    return this.db
      .with('selection', (qb) =>
        qb
          .selectFrom('asset')
          .leftJoin('smart_search', 'smart_search.assetId', 'asset.id')
          .leftJoin('caption_search', 'caption_search.assetId', 'asset.id')
          .select([
            sql<string | null>`avg(smart_search.embedding)`.as('clip'),
            sql<string | null>`avg(caption_search.embedding)`.as('caption'),
          ])
          .where('asset.id', '=', anyUuid(ids)),
      )
      .selectFrom('album')
      .crossJoin('selection')
      .innerJoinLateral(
        (eb) =>
          eb
            .selectFrom('album_asset')
            .innerJoin('asset', 'asset.id', 'album_asset.assetId')
            .leftJoin('smart_search', 'smart_search.assetId', 'asset.id')
            .leftJoin('caption_search', 'caption_search.assetId', 'asset.id')
            .whereRef('album_asset.albumId', '=', 'album.id')
            .where('asset.deletedAt', 'is', null)
            .where('asset.id', '!=', sql<string>`all(${sql.val(ids)}::uuid[])`)
            .select((eb) => [
              eb.fn.countAll<number>().as('assetCount'),
              eb.fn.min('asset.localDateTime').as('startDate'),
              eb.fn.max('asset.localDateTime').as('endDate'),
              sql<string | null>`avg(smart_search.embedding)`.as('clip'),
              sql<string | null>`avg(caption_search.embedding)`.as('caption'),
            ])
            .as('stats'),
        (join) => join.onTrue(),
      )
      .select([
        'album.id',
        'album.albumName',
        'album.folderPath',
        'stats.assetCount',
        'stats.startDate',
        'stats.endDate',
      ])
      .select(sql<number | null>`1 - (stats.clip <=> selection.clip)`.as('clipSimilarity'))
      .select(sql<number | null>`1 - (stats.caption <=> selection.caption)`.as('captionSimilarity'))
      .select((eb) =>
        eb.fn
          .coalesce(
            eb
              .selectFrom('album_asset')
              .innerJoin('asset', 'asset.id', 'album_asset.assetId')
              .innerJoin('asset_face', 'asset_face.assetId', 'asset.id')
              .innerJoin('person', 'person.personGroupId', 'asset_face.personGroupId')
              .whereRef('album_asset.albumId', '=', 'album.id')
              .whereRef('person.ownerId', '=', 'asset.ownerId')
              .where('asset.deletedAt', 'is', null)
              .where('asset_face.deletedAt', 'is', null)
              .where('asset_face.isVisible', 'is', true)
              .where('person.isHidden', 'is', false)
              .where('person.name', '!=', '')
              .select(sql<string[]>`array_agg(distinct person.name)`.as('names')),
            sql<string[]>`'{}'::text[]`,
          )
          .as('people'),
      )
      .select((eb) =>
        eb.fn
          .coalesce(
            eb
              .selectFrom('album_asset')
              .innerJoin('asset', 'asset.id', 'album_asset.assetId')
              .innerJoin('asset_exif', 'asset_exif.assetId', 'asset.id')
              .whereRef('album_asset.albumId', '=', 'album.id')
              .where('asset.deletedAt', 'is', null)
              .select(
                sql<string[]>`array_agg(distinct coalesce(asset_exif.city, asset_exif.state, asset_exif.country))
                  filter (where coalesce(asset_exif.city, asset_exif.state, asset_exif.country) is not null)`.as(
                  'names',
                ),
              ),
            sql<string[]>`'{}'::text[]`,
          )
          .as('places'),
      )
      .where('album.folderPath', 'is not', null)
      .$narrowType<{ folderPath: NotNull }>()
      .execute();
  }

  private unsortedAssets(userId: string) {
    return this.db
      .selectFrom('asset')
      .where('asset.ownerId', '=', asUuid(userId))
      .where('asset.visibility', '=', AssetVisibility.Timeline)
      .where('asset.deletedAt', 'is', null)
      .$call((qb) => withSortedFilter(qb, false));
  }

  @GenerateSql({ params: [DummyValue.UUID, DummyValue.STRING] })
  getUnsortedSources(userId: string, mediaLocation: string) {
    const relativePath = sql<string>`substr(asset."originalPath", ${mediaLocation.length + 2})`;
    const mediaRoot = sql<string>`case
      when split_part(${relativePath}, '/', 1) = 'library'
        then ${mediaLocation} || '/library/' || split_part(${relativePath}, '/', 2)
      else ${mediaLocation} || '/' || split_part(${relativePath}, '/', 1)
    end`;

    const sources = this.unsortedAssets(userId)
      .leftJoin('library', 'library.id', 'asset.libraryId')
      .leftJoinLateral(
        (eb) =>
          eb
            .selectFrom(sql<{ path: string }>`unnest(library."importPaths")`.as('import_path'))
            .select(sql<string>`rtrim(import_path, '/')`.as('path'))
            .where(sql<boolean>`starts_with(asset."originalPath", rtrim(import_path, '/') || '/')`)
            .orderBy(sql`length(import_path)`, 'desc')
            .limit(1)
            .as('import_root'),
        (join) => join.onTrue(),
      )
      .select((eb) => [eb.fn.coalesce('import_root.path', mediaRoot).as('path'), 'library.name as libraryName'])
      .as('source');

    return this.db
      .selectFrom(sources)
      .select((eb) => ['source.path', 'source.libraryName', eb.fn.countAll<number>().as('count')])
      .groupBy(['source.path', 'source.libraryName'])
      .orderBy('source.path')
      .execute();
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  async getUnsortedFolders(userId: string) {
    const rows = await this.unsortedAssets(userId)
      .select((eb) => eb.fn<string>('substring', ['asset.originalPath', eb.val('^(.*)/[^/]*$')]).as('folderPath'))
      .distinct()
      .orderBy('folderPath')
      .execute();
    return rows.map(({ folderPath }) => folderPath);
  }

  @GenerateSql({ params: [DummyValue.UUID, DummyValue.STRING] })
  getUnsortedAssetsInFolder(userId: string, folderPath: string) {
    const prefix = `${escapeLikePattern(folderPath.replace(/\/+$/, ''))}/`;
    return this.unsortedAssets(userId)
      .selectAll('asset')
      .$call(withExif)
      .where('asset.originalPath', 'like', `${prefix}%`)
      .where('asset.originalPath', 'not like', `${prefix}%/%`)
      .orderBy('asset.fileCreatedAt', 'desc')
      .execute();
  }

  @GenerateSql({
    params: [DummyValue.UUID, [{ startAt: DummyValue.DATE, endAt: DummyValue.DATE, isLocal: DummyValue.BOOLEAN }]],
  })
  getUnsortedAssetsDuring(userId: string, ranges: { startAt: Date; endAt: Date; isLocal: boolean }[]) {
    if (ranges.length === 0) {
      return Promise.resolve([]);
    }

    const values = JSON.stringify(ranges.map((range, index) => ({ index, ...range })));
    const rangeTable = sql<{ index: number; startAt: Date; endAt: Date; isLocal: boolean }>`(
      select * from jsonb_to_recordset(${values}::text::jsonb)
        as range_row("index" int, "startAt" timestamptz, "endAt" timestamptz, "isLocal" boolean)
    )`;

    return this.unsortedAssets(userId)
      .innerJoin(rangeTable.as('range'), (join) =>
        join.on(
          sql<boolean>`case
            when range."isLocal" then asset."localDateTime" >= range."startAt" and asset."localDateTime" < range."endAt"
            else asset."fileCreatedAt" >= range."startAt" and asset."fileCreatedAt" <= range."endAt"
          end`,
        ),
      )
      .select(['asset.id', 'asset.localDateTime', 'range.index'])
      .execute();
  }

  @GenerateSql({
    params: [
      DummyValue.UUID,
      [{ startAt: DummyValue.DATE, endAt: DummyValue.DATE, isLocal: DummyValue.BOOLEAN }],
      [DummyValue.UUID],
      100,
    ],
  })
  getUnsortedAssetsRelated(
    userId: string,
    ranges: { startAt: Date; endAt: Date; isLocal: boolean }[],
    selectedIds: string[],
    limit: number,
  ) {
    if (ranges.length === 0) {
      return Promise.resolve([]);
    }

    const values = JSON.stringify(ranges.map((range, index) => ({ index, ...range })));
    const rangeTable = sql<{ index: number; startAt: Date; endAt: Date; isLocal: boolean }>`(
      select * from jsonb_to_recordset(${values}::text::jsonb)
        as range_row("index" int, "startAt" timestamptz, "endAt" timestamptz, "isLocal" boolean)
    )`;

    const matches = this.unsortedAssets(userId)
      .innerJoin(rangeTable.as('range'), (join) =>
        join.on(
          sql<boolean>`case
            when range."isLocal" then asset."localDateTime" >= range."startAt" and asset."localDateTime" < range."endAt"
            else asset."fileCreatedAt" >= range."startAt" and asset."fileCreatedAt" <= range."endAt"
          end`,
        ),
      )
      .where('asset.id', '!=', sql<string>`all(${sql.val(selectedIds)}::uuid[])`)
      .select(['asset.id', sql<number[]>`array_agg(distinct range.index)`.as('ranges')])
      .groupBy('asset.id')
      .orderBy(sql`min(asset."localDateTime")`)
      .limit(limit)
      .as('match');

    return this.db
      .selectFrom(matches)
      .innerJoin('asset', 'asset.id', 'match.id')
      .leftJoin('asset_exif', 'asset_exif.assetId', 'asset.id')
      .leftJoin('smart_search', 'smart_search.assetId', 'asset.id')
      .select([
        'asset.id',
        'asset.fileCreatedAt',
        'asset.localDateTime',
        'match.ranges',
        'asset_exif.city',
        'asset_exif.latitude',
        'asset_exif.longitude',
      ])
      .select((eb) =>
        eb
          .selectFrom('smart_search as selected_search')
          .select(sql<number | null>`max(1 - (selected_search.embedding <=> smart_search.embedding))`.as('similarity'))
          .where('selected_search.assetId', '=', anyUuid(selectedIds))
          .as('similarity'),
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
      .orderBy('asset.localDateTime')
      .execute();
  }

  @GenerateSql({ params: [DummyValue.UUID, { weekday: 5, fromMinute: 840, toMinute: 1080, dayStartHours: 4 }, 100] })
  getUnsortedAssetsOnSchedule(
    userId: string,
    schedule: { weekday: number; fromMinute: number; toMinute: number; dayStartHours: number },
    limit: number,
  ) {
    const shifted = sql`(asset."localDateTime" at time zone 'UTC') - make_interval(hours => ${schedule.dayStartHours})`;
    return this.unsortedAssets(userId)
      .select(['asset.id', 'asset.localDateTime'])
      .where(sql<number>`extract(isodow from ${shifted})`, '=', schedule.weekday)
      .where((eb) =>
        eb.between(
          sql<number>`extract(hour from ${shifted}) * 60 + extract(minute from ${shifted})`,
          schedule.fromMinute,
          schedule.toMinute,
        ),
      )
      .orderBy('asset.localDateTime', 'desc')
      .limit(limit)
      .execute();
  }
}
