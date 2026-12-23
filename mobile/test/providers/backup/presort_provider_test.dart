import 'dart:async';

import 'package:drift/drift.dart' hide VerificationResult, isNull;
import 'package:drift/native.dart';
import 'package:fake_async/fake_async.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/db/main/dao/presort.dart';
import 'package:immich_mobile/data/db/main/database.dart';
import 'package:immich_mobile/domain/models/presort.model.dart';
import 'package:immich_mobile/domain/models/settings_key.dart';
import 'package:immich_mobile/infrastructure/repositories/settings.repository.dart';
import 'package:immich_mobile/providers/app_life_cycle.provider.dart';
import 'package:immich_mobile/providers/background_sync.provider.dart';
import 'package:immich_mobile/providers/backup/backup.provider.dart';
import 'package:immich_mobile/providers/backup/presort.provider.dart';
import 'package:immich_mobile/providers/infrastructure/db.provider.dart';
import 'package:immich_mobile/providers/user.provider.dart';
import 'package:immich_mobile/services/foreground_upload.service.dart';
import 'package:immich_mobile/utils/upload_speed_calculator.dart';
import 'package:mocktail/mocktail.dart';

import '../../infrastructure/repository.mock.dart';
import '../../service.mocks.dart';
import '../../unit/factories/local_asset_factory.dart';
import '../../unit/factories/user_factory.dart';

class MockPresortRepository extends Mock implements PresortRepository {}

void main() {
  late Drift settingsDb;
  late MockPresortRepository presortRepository;
  late MockForegroundUploadService uploadService;
  late MockBackgroundSyncManager backgroundSync;
  late ProviderContainer container;

  final asset = LocalAssetFactory.create();
  final otherAsset = LocalAssetFactory.create();

  setUpAll(() async {
    settingsDb = Drift(DatabaseConnection(NativeDatabase.memory(), closeStreamsSynchronously: true));
    await SettingsRepository.ensureInitialized(settingsDb);
    registerFallbackValue(Completer<void>());
    registerFallbackValue(const UploadCallbacks());
    registerFallbackValue(asset);
    registerFallbackValue(PresortDecision.upload);
  });

  tearDownAll(() => settingsDb.close());

  setUp(() async {
    await SettingsRepository.instance.write(SettingsKey.backupEnabled, true);

    presortRepository = MockPresortRepository();
    uploadService = MockForegroundUploadService();
    backgroundSync = MockBackgroundSyncManager();
    final userService = MockUserService();
    final drift = MockDrift();

    when(() => drift.presortRepository).thenReturn(presortRepository);
    when(() => presortRepository.approveKnownAssets()).thenAnswer((_) async {});
    when(() => presortRepository.decide(any(), any())).thenAnswer((_) async {});
    when(() => presortRepository.clearDecision(any())).thenAnswer((_) async {});
    when(() => userService.tryGetMyUser()).thenReturn(UserFactory.createDto());
    when(() => userService.watchMyUser()).thenAnswer((_) => const Stream.empty());
    when(() => backgroundSync.syncLocal()).thenAnswer((_) async {});
    when(() => backgroundSync.syncRemote()).thenAnswer((_) async => true);
    when(() => uploadService.getBackupCounts(any())).thenAnswer((_) async => (total: 0, remainder: 0, processing: 0));
    when(
      () => uploadService.uploadCandidates(any(), any(), callbacks: any(named: 'callbacks')),
    ).thenAnswer((_) async {});

    container = ProviderContainer(
      overrides: [
        driftProvider.overrideWithValue(drift),
        backgroundSyncProvider.overrideWithValue(backgroundSync),
        currentUserProvider.overrideWith((_) => CurrentUserProvider(userService)),
        backupProvider.overrideWith(
          (_) => BackupNotifier(uploadService, MockBackgroundUploadService(), UploadSpeedManager()),
        ),
      ],
    );
  });

  tearDown(() async {
    container.dispose();
    await SettingsRepository.instance.clear([SettingsKey.backupEnabled, SettingsKey.backupPresort]);
  });

  PresortNotifier notifier() => container.read(presortProvider.notifier);
  PresortState state() => container.read(presortProvider);
  VerificationResult verifyUploads() =>
      verify(() => uploadService.uploadCandidates(any(), any(), callbacks: any(named: 'callbacks')));
  void verifyNoUploads() =>
      verifyNever(() => uploadService.uploadCandidates(any(), any(), callbacks: any(named: 'callbacks')));

  test('turning presorting on syncs the device before approving the known assets', () async {
    await notifier().setEnabled(true);

    verifyInOrder([() => backgroundSync.syncLocal(), () => presortRepository.approveKnownAssets()]);
    expect(SettingsRepository.instance.appConfig.backup.presort, isTrue);
  });

  test('approved assets are uploaded in one run after the undo window', () {
    fakeAsync((async) {
      unawaited(notifier().decide(asset, PresortDecision.upload));
      async.elapse(const Duration(seconds: 3));
      unawaited(notifier().decide(otherAsset, PresortDecision.upload));
      async.elapse(const Duration(seconds: 3));
      verifyNoUploads();

      async.elapse(kPresortUndoWindow);
      verifyUploads().called(1);
      expect(state().history, isEmpty);
    });
  });

  test('skipped assets do not start an upload and can still be undone', () {
    fakeAsync((async) {
      unawaited(notifier().decide(asset, PresortDecision.skip));
      async.elapse(kPresortUndoWindow * 2);
      verifyNoUploads();

      unawaited(notifier().undo());
      async.flushMicrotasks();
      verify(() => presortRepository.clearDecision(asset.id)).called(1);
      expect(state().history, isEmpty);
    });
  });

  test('a running backup is not interrupted by newly approved assets', () {
    fakeAsync((async) {
      final runningUpload = Completer<void>();
      final cancelTokens = <Completer<void>>[];
      when(() => uploadService.uploadCandidates(any(), any(), callbacks: any(named: 'callbacks'))).thenAnswer((call) {
        cancelTokens.add(call.positionalArguments[1] as Completer<void>);
        return cancelTokens.length == 1 ? runningUpload.future : Future.value();
      });

      unawaited(container.read(backupProvider.notifier).startForegroundBackup('user-1'));
      async.flushMicrotasks();
      unawaited(notifier().decide(asset, PresortDecision.upload));
      async.elapse(kPresortUndoWindow * 2);
      expect(cancelTokens, hasLength(1));
      expect(cancelTokens.first.isCompleted, isFalse);

      runningUpload.complete();
      async.flushMicrotasks();
      expect(cancelTokens, hasLength(2));
    });
  });

  test('nothing is uploaded while the backup is off or the app is in the background', () async {
    await SettingsRepository.instance.write(SettingsKey.backupEnabled, false);
    fakeAsync((async) {
      unawaited(notifier().decide(asset, PresortDecision.upload));
      async.elapse(kPresortUndoWindow * 2);
      verifyNoUploads();
    });

    await SettingsRepository.instance.write(SettingsKey.backupEnabled, true);
    fakeAsync((async) {
      unawaited(notifier().decide(asset, PresortDecision.upload));
      async.flushMicrotasks();
      container.read(appStateProvider.notifier).handleAppInactivity();
      async.elapse(kPresortUndoWindow * 2);
      verifyNoUploads();
    });
  });

  test('undo restores a deferred asset to its place', () async {
    notifier().defer(asset);
    expect(state().deferredIds, [asset.id]);

    await notifier().undo();
    expect(state().deferredIds, isEmpty);
    expect(state().history, isEmpty);
  });
}
