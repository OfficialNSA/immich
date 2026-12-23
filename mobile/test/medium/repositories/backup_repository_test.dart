import 'package:drift/drift.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:immich_mobile/data/db/main/dao/presort.dart';
import 'package:immich_mobile/data/db/main/table/local/asset.dart';
import 'package:immich_mobile/domain/models/album/local_album.model.dart';
import 'package:immich_mobile/domain/models/asset/base_asset.model.dart';
import 'package:immich_mobile/domain/models/presort.model.dart';
import 'package:immich_mobile/domain/models/settings_key.dart';
import 'package:immich_mobile/infrastructure/repositories/backup.repository.dart';
import 'package:immich_mobile/infrastructure/repositories/settings.repository.dart';
import 'package:immich_mobile/utils/option.dart';

import '../repository_context.dart';

void main() {
  late MediumRepositoryContext ctx;
  late BackupRepository sut;

  setUpAll(() async {
    driftRuntimeOptions.dontWarnAboutMultipleDatabases = true;
    await SettingsRepository.ensureInitialized(MediumRepositoryContext().db);
  });

  setUp(() {
    ctx = MediumRepositoryContext();
    sut = BackupRepository(ctx.db);
  });

  tearDown(() async {
    await ctx.dispose();
  });

  group('getAllCounts', () {
    late String userId;

    setUp(() async {
      final user = await ctx.newUser();
      userId = user.id;
    });

    test('returns zeros when no albums exist', () async {
      final result = await sut.getAllCounts(userId);
      expect(result.total, 0);
      expect(result.remainder, 0);
      expect(result.processing, 0);
    });

    test('returns zeros when no selected albums exist', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.none);
      final asset = await ctx.newLocalAsset();
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset.id);

      final result = await sut.getAllCounts(userId);
      expect(result.total, 0);
      expect(result.remainder, 0);
      expect(result.processing, 0);
    });

    test('counts asset in selected album as total and remainder', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final asset = await ctx.newLocalAsset();
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset.id);

      final result = await sut.getAllCounts(userId);
      expect(result.total, 1);
      expect(result.remainder, 1);
      expect(result.processing, 0);
    });

    test('backed up asset reduces remainder', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final remote = await ctx.newRemoteAsset(ownerId: userId);
      final local = await ctx.newLocalAsset(checksum: remote.checksum);
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: local.id);

      final result = await sut.getAllCounts(userId);
      expect(result.total, 1);
      expect(result.remainder, 0);
      expect(result.processing, 0);
    });

    test('asset with null checksum is counted as processing', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final asset = await ctx.newLocalAsset(checksumOption: const Option.none());
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset.id);

      final result = await sut.getAllCounts(userId);
      expect(result.total, 1);
      expect(result.remainder, 1);
      expect(result.processing, 1);
    });

    test('asset in excluded album is not counted even if also in selected album', () async {
      final selectedAlbum = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final excludedAlbum = await ctx.newLocalAlbum(backupSelection: BackupSelection.excluded);
      final asset = await ctx.newLocalAsset();
      await ctx.newLocalAlbumAsset(albumId: selectedAlbum.id, assetId: asset.id);
      await ctx.newLocalAlbumAsset(albumId: excludedAlbum.id, assetId: asset.id);

      final result = await sut.getAllCounts(userId);
      expect(result.total, 0);
      expect(result.remainder, 0);
    });

    test('counts assets across multiple selected albums without duplicates', () async {
      final album1 = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final album2 = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final asset = await ctx.newLocalAsset();
      // Same asset in two selected albums
      await ctx.newLocalAlbumAsset(albumId: album1.id, assetId: asset.id);
      await ctx.newLocalAlbumAsset(albumId: album2.id, assetId: asset.id);

      final result = await sut.getAllCounts(userId);
      expect(result.total, 1);
    });

    test('backed up asset for different user is still counted as remainder', () async {
      final otherUser = await ctx.newUser();
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final remote = await ctx.newRemoteAsset(ownerId: otherUser.id);
      final local = await ctx.newLocalAsset(checksum: remote.checksum);
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: local.id);

      final result = await sut.getAllCounts(userId);
      expect(result.total, 1);
      expect(result.remainder, 1);
    });

    test('mixed assets produce correct combined counts', () async {
      final selectedAlbum = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);

      // backed up
      final remote1 = await ctx.newRemoteAsset(ownerId: userId);
      final local1 = await ctx.newLocalAsset(checksum: remote1.checksum);
      await ctx.newLocalAlbumAsset(albumId: selectedAlbum.id, assetId: local1.id);

      // not backed up, has checksum
      final local2 = await ctx.newLocalAsset();
      await ctx.newLocalAlbumAsset(albumId: selectedAlbum.id, assetId: local2.id);

      // processing (null checksum)
      final local3 = await ctx.newLocalAsset(checksumOption: const Option.none());
      await ctx.newLocalAlbumAsset(albumId: selectedAlbum.id, assetId: local3.id);

      final result = await sut.getAllCounts(userId);
      expect(result.total, 3);
      expect(result.remainder, 2); // local2 + local3
      expect(result.processing, 1); // local3
    });
  });

  group('getCandidates', () {
    late String userId;

    setUp(() async {
      final user = await ctx.newUser();
      userId = user.id;
    });

    test('returns empty list when no selected albums exist', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.none);
      final asset = await ctx.newLocalAsset();
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset.id);

      final result = await sut.getCandidates(userId);
      expect(result, isEmpty);
    });

    test('returns asset in selected album that is not backed up', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final asset = await ctx.newLocalAsset();
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset.id);

      final result = await sut.getCandidates(userId);
      expect(result.length, 1);
      expect(result.first.id, asset.id);
    });

    test('excludes asset already backed up for the same user', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final remote = await ctx.newRemoteAsset(ownerId: userId);
      final local = await ctx.newLocalAsset(checksum: remote.checksum);
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: local.id);

      final result = await sut.getCandidates(userId);
      expect(result, isEmpty);
    });

    test('includes asset backed up for a different user', () async {
      final otherUser = await ctx.newUser();
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final remote = await ctx.newRemoteAsset(ownerId: otherUser.id);
      final local = await ctx.newLocalAsset(checksum: remote.checksum);
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: local.id);

      final result = await sut.getCandidates(userId);
      expect(result.length, 1);
      expect(result.first.id, local.id);
    });

    test('excludes asset in excluded album even if also in selected album', () async {
      final selectedAlbum = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final excludedAlbum = await ctx.newLocalAlbum(backupSelection: BackupSelection.excluded);
      final asset = await ctx.newLocalAsset();
      await ctx.newLocalAlbumAsset(albumId: selectedAlbum.id, assetId: asset.id);
      await ctx.newLocalAlbumAsset(albumId: excludedAlbum.id, assetId: asset.id);

      final result = await sut.getCandidates(userId);
      expect(result, isEmpty);
    });

    test('excludes asset with null checksum when onlyHashed is true', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final asset = await ctx.newLocalAsset(checksumOption: const Option.none());
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset.id);

      final result = await sut.getCandidates(userId);
      expect(result, isEmpty);
    });

    test('includes asset with null checksum when onlyHashed is false', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final asset = await ctx.newLocalAsset(checksumOption: const Option.none());
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset.id);

      final result = await sut.getCandidates(userId, onlyHashed: false);
      expect(result.length, 1);
      expect(result.first.id, asset.id);
    });

    test('returns assets ordered by createdAt descending', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final asset1 = await ctx.newLocalAsset(createdAt: DateTime(2024, 1, 1));
      final asset2 = await ctx.newLocalAsset(createdAt: DateTime(2024, 3, 1));
      final asset3 = await ctx.newLocalAsset(createdAt: DateTime(2024, 2, 1));
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset1.id);
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset2.id);
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset3.id);

      final result = await sut.getCandidates(userId);
      expect(result.map((a) => a.id).toList(), [asset2.id, asset3.id, asset1.id]);
    });

    test('does not return duplicate when asset is in multiple selected albums', () async {
      final album1 = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final album2 = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final asset = await ctx.newLocalAsset();
      await ctx.newLocalAlbumAsset(albumId: album1.id, assetId: asset.id);
      await ctx.newLocalAlbumAsset(albumId: album2.id, assetId: asset.id);

      final result = await sut.getCandidates(userId);
      expect(result.length, 1);
      expect(result.first.id, asset.id);
    });

    test('marks an asset only when the saved server list does not accept its upload extension', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final asset = await ctx.newLocalAsset();
      await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset.id);

      expect(await sut.markIfUnsupported(asset.id, '.djvu'), isFalse);

      await SettingsRepository.instance.write(SettingsKey.supportedFileExtensions, {'.jpg', '.mp4'});
      addTearDown(() => SettingsRepository.instance.clear([SettingsKey.supportedFileExtensions]));

      expect(await sut.markIfUnsupported(asset.id, '.JPG'), isFalse);
      expect(await sut.getCandidates(userId), hasLength(1));

      expect(await sut.markIfUnsupported(asset.id, ''), isTrue);
      expect(await sut.markIfUnsupported(asset.id, '.mpv'), isTrue);
      expect(await sut.getCandidates(userId), isEmpty);
    });

    test('leaves marked assets out until the marks are cleared, unless they are on the server', () async {
      final album = await ctx.newLocalAlbum(backupSelection: BackupSelection.selected);
      final photo = await ctx.newLocalAsset();
      final scan = await ctx.newLocalAsset(unsupported: true);
      final remote = await ctx.newRemoteAsset(ownerId: userId);
      final uploaded = await ctx.newLocalAsset(checksum: remote.checksum, unsupported: true);
      for (final asset in [photo, scan, uploaded]) {
        await ctx.newLocalAlbumAsset(albumId: album.id, assetId: asset.id);
      }

      expect(await sut.getAllCounts(userId), (total: 2, remainder: 1, processing: 0));
      expect((await sut.getCandidates(userId)).map((asset) => asset.id), [photo.id]);

      await sut.clearUnsupported();

      expect(await sut.getAllCounts(userId), (total: 3, remainder: 2, processing: 0));
      expect((await sut.getCandidates(userId)).map((asset) => asset.id), unorderedEquals([photo.id, scan.id]));
    });
  });

  group('presorting', () {
    late String userId;
    late String albumId;
    late PresortRepository presort;

    setUp(() async {
      userId = (await ctx.newUser()).id;
      albumId = (await ctx.newLocalAlbum(backupSelection: BackupSelection.selected)).id;
      presort = PresortRepository(ctx.db);
      await SettingsRepository.instance.write(SettingsKey.backupPresort, true);
      addTearDown(() => SettingsRepository.instance.clear([SettingsKey.backupPresort]));
    });

    Future<LocalAsset> newAlbumAsset({String? checksum, Option<String>? checksumOption, DateTime? createdAt}) async {
      final asset = await ctx.newLocalAsset(checksum: checksum, checksumOption: checksumOption, createdAt: createdAt);
      await ctx.newLocalAlbumAsset(albumId: albumId, assetId: asset.id);
      return asset.toDto();
    }

    Future<List<String>> candidateIds() async => (await sut.getCandidates(userId)).map((asset) => asset.id).toList();
    Future<List<String>> undecidedIds() async =>
        (await sut.watchUndecided(userId).first).map((asset) => asset.id).toList();

    test('keeps backing up known assets and holds back the ones that appear later', () async {
      final known = await newAlbumAsset();
      final unhashed = await newAlbumAsset(checksumOption: const Option.none());
      await presort.approveKnownAssets();
      final added = await newAlbumAsset();

      expect(await candidateIds(), [known.id]);
      expect(
        (await sut.getCandidates(userId, onlyHashed: false)).map((asset) => asset.id),
        unorderedEquals([known.id, unhashed.id]),
      );
      expect(await undecidedIds(), [added.id]);
      expect(await sut.getAllCounts(userId), (total: 2, remainder: 2, processing: 1));
    });

    test('backs up an approved asset and never a skipped one', () async {
      final approved = await newAlbumAsset();
      final skipped = await newAlbumAsset();
      await presort.decide(approved, PresortDecision.upload);
      await presort.decide(skipped, PresortDecision.skip);

      expect(await candidateIds(), [approved.id]);
      expect(await undecidedIds(), isEmpty);
      expect(await sut.getAllCounts(userId), (total: 1, remainder: 1, processing: 0));
    });

    test('turning presorting off releases undecided assets but not skipped ones', () async {
      final undecided = await newAlbumAsset();
      final skipped = await newAlbumAsset();
      await presort.decide(skipped, PresortDecision.skip);
      await SettingsRepository.instance.write(SettingsKey.backupPresort, false);

      expect(await candidateIds(), [undecided.id]);
      expect(await sut.getAllCounts(userId), (total: 1, remainder: 1, processing: 0));
    });

    test('turning presorting on again keeps earlier decisions', () async {
      final skipped = await newAlbumAsset();
      await presort.decide(skipped, PresortDecision.skip);
      await presort.approveKnownAssets();

      expect(await candidateIds(), isEmpty);
      expect(await undecidedIds(), isEmpty);
    });

    test('clearing a decision brings the asset back', () async {
      final asset = await newAlbumAsset();
      await presort.decide(asset, PresortDecision.skip);
      await presort.clearDecision(asset.id);

      expect(await undecidedIds(), [asset.id]);
    });

    test('asks again when the content behind an asset id changed', () async {
      final asset = await newAlbumAsset(checksum: 'before');
      await presort.decide(asset, PresortDecision.skip);
      await ctx.db.managers.localAssetEntity
          .filter((row) => row.id.equals(asset.id))
          .update((row) => row(checksum: const Value('after')));

      expect(await undecidedIds(), [asset.id]);
    });

    test('lists undecided assets oldest first without hashing or uploaded ones', () async {
      final newer = await newAlbumAsset(createdAt: DateTime(2024, 3, 1));
      final older = await newAlbumAsset(createdAt: DateTime(2024, 1, 1));
      await newAlbumAsset(checksumOption: const Option.none());
      final remote = await ctx.newRemoteAsset(ownerId: userId);
      await newAlbumAsset(checksum: remote.checksum);
      await ctx.newLocalAsset();

      expect(await undecidedIds(), [older.id, newer.id]);
    });
  });
}
