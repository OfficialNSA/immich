import 'package:drift/drift.dart';
import 'package:immich_mobile/data/db/main/dao/presort.drift.dart';
import 'package:immich_mobile/data/db/main/database.dart';
import 'package:immich_mobile/data/db/main/table/local/presort_decision.drift.dart';
import 'package:immich_mobile/domain/models/asset/base_asset.model.dart';
import 'package:immich_mobile/domain/models/presort.model.dart';

@DriftAccessor()
class PresortRepository extends DatabaseAccessor<Drift> with $PresortRepositoryMixin {
  PresortRepository(super.attachedDatabase);

  Drift get _db => attachedDatabase;

  Future<void> approveKnownAssets() {
    final decision = Constant(PresortDecision.upload.index);
    final knownAssets = _db.localAssetEntity.selectOnly()..addColumns([_db.localAssetEntity.id, decision]);

    return into(_db.presortDecisionEntity).insertFromSelect(
      knownAssets,
      columns: {
        _db.presortDecisionEntity.assetId: _db.localAssetEntity.id,
        _db.presortDecisionEntity.decision: decision,
      },
      mode: InsertMode.insertOrIgnore,
    );
  }

  Future<void> decide(LocalAsset asset, PresortDecision decision) {
    return _db.presortDecisionEntity.insertOnConflictUpdate(
      PresortDecisionEntityCompanion.insert(assetId: asset.id, checksum: Value(asset.checksum), decision: decision),
    );
  }

  Future<void> clearDecision(String assetId) {
    return _db.presortDecisionEntity.deleteWhere((row) => row.assetId.equals(assetId));
  }
}
