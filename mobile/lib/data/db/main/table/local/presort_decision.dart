import 'package:drift/drift.dart';
import 'package:immich_mobile/data/db/util/defaults_mixin.dart';
import 'package:immich_mobile/domain/models/presort.model.dart';

class PresortDecisionEntity extends Table with DriftDefaultsMixin {
  const PresortDecisionEntity();

  TextColumn get assetId => text()();

  TextColumn get checksum => text().nullable()();

  IntColumn get decision => intEnum<PresortDecision>()();

  @override
  Set<Column> get primaryKey => {assetId};
}
