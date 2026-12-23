import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/db/main/dao/presort.dart';
import 'package:immich_mobile/domain/models/asset/base_asset.model.dart';
import 'package:immich_mobile/domain/models/presort.model.dart';
import 'package:immich_mobile/providers/app_life_cycle.provider.dart';
import 'package:immich_mobile/providers/background_sync.provider.dart';
import 'package:immich_mobile/providers/backup/backup.provider.dart';
import 'package:immich_mobile/providers/infrastructure/db.provider.dart';
import 'package:immich_mobile/providers/infrastructure/settings.provider.dart';
import 'package:immich_mobile/providers/user.provider.dart';
import 'package:logging/logging.dart';

const kPresortUndoWindow = Duration(seconds: 5);

typedef PresortStep = ({LocalAsset asset, PresortDecision? decision});

@immutable
class PresortState {
  const PresortState({this.history = const [], this.deferredIds = const []});

  final List<PresortStep> history;
  final List<String> deferredIds;

  int deferCount(String assetId) => history.where((step) => step.asset.id == assetId && step.decision == null).length;

  PresortState copyWith({List<PresortStep>? history, List<String>? deferredIds}) =>
      PresortState(history: history ?? this.history, deferredIds: deferredIds ?? this.deferredIds);
}

final _undecidedAssetsProvider = StreamProvider.autoDispose<List<LocalAsset>>((ref) {
  final userId = ref.watch(currentUserProvider.select((user) => user?.id));
  if (userId == null) {
    return Stream.value(const []);
  }
  return ref.watch(driftProvider).backupRepository.watchUndecided(userId);
});

final presortQueueProvider = Provider.autoDispose<AsyncValue<List<LocalAsset>>>((ref) {
  final deferredIds = ref.watch(presortProvider.select((state) => state.deferredIds));
  return ref.watch(_undecidedAssetsProvider).whenData((assets) {
    final deferred = {for (final id in deferredIds) id: null as LocalAsset?};
    final upcoming = <LocalAsset>[];
    for (final asset in assets) {
      if (deferred.containsKey(asset.id)) {
        deferred[asset.id] = asset;
      } else {
        upcoming.add(asset);
      }
    }
    return [...upcoming, ...deferred.values.nonNulls];
  });
});

final presortProvider = NotifierProvider<PresortNotifier, PresortState>(PresortNotifier.new);

class PresortNotifier extends Notifier<PresortState> {
  final _log = Logger('PresortNotifier');
  Timer? _uploadTimer;
  bool _isUploadQueued = false;

  @override
  PresortState build() {
    ref.onDispose(() => _uploadTimer?.cancel());
    return const PresortState();
  }

  PresortRepository get _repository => ref.read(driftProvider).presortRepository;

  Future<void> setEnabled(bool isEnabled) async {
    if (isEnabled) {
      await ref.read(backgroundSyncProvider).syncLocal();
      await _repository.approveKnownAssets();
    }
    await ref.read(settingsProvider).write(.backupPresort, isEnabled);
    state = const PresortState();

    final userId = ref.read(currentUserProvider)?.id;
    if (userId != null) {
      await ref.read(backupProvider.notifier).getBackupStatus(userId);
    }
    if (!isEnabled) {
      unawaited(_uploadApproved());
    }
  }

  Future<void> decide(LocalAsset asset, PresortDecision decision) async {
    await _repository.decide(asset, decision);
    state = state.copyWith(history: [...state.history, (asset: asset, decision: decision)]);
    if (decision == .upload) {
      _scheduleUpload();
    }
  }

  void defer(LocalAsset asset) {
    state = state.copyWith(
      history: [...state.history, (asset: asset, decision: null)],
      deferredIds: [...state.deferredIds.where((id) => id != asset.id), asset.id],
    );
  }

  Future<void> undo() async {
    final step = state.history.lastOrNull;
    if (step == null) {
      return;
    }
    await _repository.clearDecision(step.asset.id);
    state = PresortState(
      history: state.history.sublist(0, state.history.length - 1),
      deferredIds: state.deferredIds.where((id) => id != step.asset.id).toList(),
    );
  }

  void _scheduleUpload() {
    _uploadTimer?.cancel();
    if (_canUpload) {
      _uploadTimer = Timer(kPresortUndoWindow, () => unawaited(_uploadApproved()));
    }
  }

  bool get _canUpload =>
      ref.read(appConfigProvider).backup.enabled &&
      const [AppLifeCycleEnum.active, AppLifeCycleEnum.resumed].contains(ref.read(appStateProvider));

  Future<void> _uploadApproved() async {
    if (!_canUpload) {
      return;
    }
    state = state.copyWith(history: state.history.where((step) => step.decision != .upload).toList());
    if (_isUploadQueued) {
      return;
    }

    _isUploadQueued = true;
    final backup = ref.read(backupProvider.notifier);
    try {
      await backup.waitUntilIdle();
      final isSynced = await ref.read(backgroundSyncProvider).syncRemote();
      final userId = ref.read(currentUserProvider)?.id;
      if (!isSynced || userId == null || !_canUpload) {
        return;
      }
      _isUploadQueued = false;
      await backup.startForegroundBackup(userId);
    } catch (error, stack) {
      _log.warning('Failed to upload the approved assets', error, stack);
    } finally {
      _isUploadQueued = false;
    }
  }
}
