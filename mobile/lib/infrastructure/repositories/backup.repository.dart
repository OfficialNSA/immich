import 'dart:async';

import 'package:drift/drift.dart';
import 'package:immich_mobile/data/db/main/database.dart';
import 'package:immich_mobile/data/db/main/table/local/album_asset.drift.dart';
import 'package:immich_mobile/data/db/main/table/local/asset.dart';
import 'package:immich_mobile/data/db/main/table/local/asset.drift.dart';
import 'package:immich_mobile/domain/models/album/local_album.model.dart';
import 'package:immich_mobile/domain/models/asset/base_asset.model.dart';
import 'package:immich_mobile/domain/models/presort.model.dart';
import 'package:immich_mobile/infrastructure/repositories/backup.repository.drift.dart';
import 'package:immich_mobile/infrastructure/repositories/settings.repository.dart';

@DriftAccessor()
class BackupRepository extends DatabaseAccessor<Drift> with $BackupRepositoryMixin {
  BackupRepository(super.attachedDatabase);

  Drift get _db => attachedDatabase;

  JoinedSelectStatement<$LocalAlbumAssetEntityTable, LocalAlbumAssetEntityData> _getExcludedSubquery() {
    return _db.localAlbumAssetEntity.selectOnly()
      ..addColumns([_db.localAlbumAssetEntity.assetId])
      ..join([
        innerJoin(
          _db.localAlbumEntity,
          _db.localAlbumAssetEntity.albumId.equalsExp(_db.localAlbumEntity.id),
          useColumns: false,
        ),
      ])
      ..where(_db.localAlbumEntity.backupSelection.equalsValue(BackupSelection.excluded));
  }

  bool get _isPresortEnabled => SettingsRepository.instance.appConfig.backup.presort;

  Expression<bool> _hasPresortDecision($LocalAssetEntityTable lae, Iterable<PresortDecision> decisions) {
    final presort = _db.presortDecisionEntity;
    return existsQuery(
      presort.selectOnly()
        ..addColumns([presort.assetId])
        ..where(
          presort.assetId.equalsExp(lae.id) &
              (presort.checksum.isNull() | presort.checksum.equalsExp(lae.checksum)) &
              presort.decision.isInValues(decisions),
        ),
    );
  }

  /// Returns all backup-related counts in a single query.
  ///
  /// - total:     number of distinct assets in selected albums, excluding those that are also in excluded albums
  /// - backup:    number of those assets that already exist on the server for [userId]
  /// - remainder: number of those assets that do not yet exist on the server for [userId]
  ///              (includes processing)
  /// - processing: number of those assets that are still preparing/have a null checksum
  ///
  /// Unsupported assets that are not on the server are left out, and so are assets
  /// that presorting holds back from the backup.
  Future<({int total, int remainder, int processing})> getAllCounts(String userId) async {
    final isPresortEnabled = _isPresortEnabled;
    final sql =
        '''
        SELECT
        COUNT(*) AS total_count,
        COUNT(*) FILTER (WHERE lae.checksum IS NULL) AS processing_count,
        COUNT(*) FILTER (WHERE rae.id IS NULL) AS remainder_count
        FROM local_asset_entity lae
        LEFT JOIN main.remote_asset_entity rae
            ON lae.checksum = rae.checksum AND rae.owner_id = ?1
        WHERE EXISTS (
            SELECT 1
            FROM local_album_asset_entity laa
            INNER JOIN main.local_album_entity la on laa.album_id = la.id
            WHERE laa.asset_id = lae.id
                AND la.backup_selection = ?2
        )
        AND (lae.unsupported = 0 OR rae.id IS NOT NULL)
        AND (
            rae.id IS NOT NULL
            OR ${isPresortEnabled ? '' : 'NOT'} EXISTS (
                SELECT 1
                FROM presort_decision_entity pde
                WHERE pde.asset_id = lae.id
                    AND (pde.checksum IS NULL OR pde.checksum = lae.checksum)
                    AND pde.decision = ?4
            )
        )
        AND NOT EXISTS (
            SELECT 1
            FROM local_album_asset_entity laa
            INNER JOIN main.local_album_entity la on laa.album_id = la.id
            WHERE laa.asset_id = lae.id
                AND la.backup_selection = ?3
        );
      ''';

    final row = await _db
        .customSelect(
          sql,
          variables: [
            Variable.withString(userId),
            Variable.withInt(BackupSelection.selected.index),
            Variable.withInt(BackupSelection.excluded.index),
            Variable.withInt((isPresortEnabled ? PresortDecision.upload : PresortDecision.skip).index),
          ],
          readsFrom: {
            _db.localAlbumAssetEntity,
            _db.localAlbumEntity,
            _db.localAssetEntity,
            _db.remoteAssetEntity,
            _db.presortDecisionEntity,
          },
        )
        .getSingle();

    final data = row.data;
    return (
      total: (data['total_count'] as int?) ?? 0,
      remainder: (data['remainder_count'] as int?) ?? 0,
      processing: (data['processing_count'] as int?) ?? 0,
    );
  }

  SimpleSelectStatement<$LocalAssetEntityTable, LocalAssetEntityData> _notBackedUpQuery(String userId) {
    final selectedAlbumIds = _db.localAlbumEntity.selectOnly(distinct: true)
      ..addColumns([_db.localAlbumEntity.id])
      ..where(_db.localAlbumEntity.backupSelection.equalsValue(BackupSelection.selected));

    return _db.localAssetEntity.select()
      ..where(
        (lae) =>
            existsQuery(
              _db.localAlbumAssetEntity.selectOnly()
                ..addColumns([_db.localAlbumAssetEntity.assetId])
                ..where(
                  _db.localAlbumAssetEntity.albumId.isInQuery(selectedAlbumIds) &
                      _db.localAlbumAssetEntity.assetId.equalsExp(lae.id),
                ),
            ) &
            notExistsQuery(
              _db.remoteAssetEntity.selectOnly()
                ..addColumns([_db.remoteAssetEntity.checksum])
                ..where(
                  _db.remoteAssetEntity.checksum.equalsExp(lae.checksum) & _db.remoteAssetEntity.ownerId.equals(userId),
                ),
            ) &
            lae.id.isNotInQuery(_getExcludedSubquery()),
      )
      ..where((lae) => lae.unsupported.equals(false));
  }

  Future<List<LocalAsset>> getCandidates(String userId, {bool onlyHashed = true}) async {
    final isPresortEnabled = _isPresortEnabled;
    final query = _notBackedUpQuery(userId)
      ..where(
        (lae) => isPresortEnabled
            ? _hasPresortDecision(lae, const [PresortDecision.upload])
            : _hasPresortDecision(lae, const [PresortDecision.skip]).not(),
      )
      ..orderBy([(localAsset) => OrderingTerm.desc(localAsset.createdAt)]);

    if (onlyHashed) {
      query.where((lae) => lae.checksum.isNotNull());
    }

    return query.map((localAsset) => localAsset.toDto()).get();
  }

  Stream<List<LocalAsset>> watchUndecided(String userId) {
    final query = _notBackedUpQuery(userId)
      ..where((lae) => lae.checksum.isNotNull() & _hasPresortDecision(lae, PresortDecision.values).not())
      ..orderBy([
        (localAsset) => OrderingTerm.asc(localAsset.createdAt),
        (localAsset) => OrderingTerm.asc(localAsset.id),
      ]);

    return query.map((localAsset) => localAsset.toDto()).watch();
  }

  Future<bool> markIfUnsupported(String assetId, String extension) async {
    // TODO: Move to a base backup service once the upload services are refactored
    final supported = SettingsRepository.instance.appConfig.supportedFileExtensions;
    if (supported == null || supported.contains(extension.toLowerCase())) {
      return false;
    }

    await _db.managers.localAssetEntity
        .filter((e) => e.id.equals(assetId))
        .update((o) => o(unsupported: const Value(true)));
    return true;
  }

  Future<void> clearUnsupported() {
    return _db.managers.localAssetEntity
        .filter((e) => e.unsupported.equals(true))
        .update((o) => o(unsupported: const Value(false)));
  }
}
