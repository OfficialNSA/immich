import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/domain/models/asset/base_asset.model.dart';
import 'package:immich_mobile/domain/models/presort.model.dart';
import 'package:immich_mobile/domain/models/settings_key.dart';
import 'package:immich_mobile/infrastructure/repositories/settings.repository.dart';
import 'package:immich_mobile/presentation/pages/swipe.page.dart';
import 'package:immich_mobile/providers/backup/presort.provider.dart';

import '../factories/local_asset_factory.dart';
import 'presentation_context.dart';

class FakePresortNotifier extends PresortNotifier {
  FakePresortNotifier(this.assets);

  final List<LocalAsset> assets;
  final decisions = <String, PresortDecision>{};

  @override
  PresortState build() => const PresortState();

  @override
  Future<void> decide(LocalAsset asset, PresortDecision decision) async {
    decisions[asset.id] = decision;
    state = state.copyWith(history: [...state.history, (asset: asset, decision: decision)]);
  }

  @override
  Future<void> undo() async {
    final step = state.history.last;
    decisions.remove(step.asset.id);
    state = PresortState(history: state.history.sublist(0, state.history.length - 1));
  }
}

void main() {
  late PresentationContext context;
  late FakePresortNotifier presort;
  late LocalAsset first;
  late LocalAsset second;

  setUp(() async {
    context = await PresentationContext.create();
    await SettingsRepository.instance.write(SettingsKey.backupEnabled, true);
    first = LocalAssetFactory.create(name: 'first.jpg');
    second = LocalAssetFactory.create(name: 'second.jpg');
    presort = FakePresortNotifier([first, second]);
  });
  tearDown(() async => await context.dispose());

  Future<void> pumpView(WidgetTester tester) => tester.pumpTestWidget(
    context,
    const PresortView(),
    overrides: [
      presortProvider.overrideWith(() => presort),
      presortQueueProvider.overrideWith((ref) {
        final state = ref.watch(presortProvider);
        final open = presort.assets.where((asset) => !presort.decisions.containsKey(asset.id));
        return AsyncData([
          ...open.where((asset) => !state.deferredIds.contains(asset.id)),
          ...open.where((asset) => state.deferredIds.contains(asset.id)),
        ]);
      }),
    ],
    expectSettle: false,
  );

  Future<void> finishSwipe(WidgetTester tester) async {
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    await tester.pump();
  }

  Future<void> swipeCard(WidgetTester tester, double distance) async {
    await tester.timedDrag(find.text('first.jpg'), Offset(distance, 0), const Duration(seconds: 1));
    await finishSwipe(tester);
  }

  testWidgets('swiping right approves the upload', (tester) async {
    await pumpView(tester);
    await swipeCard(tester, 500);

    expect(presort.decisions, {first.id: PresortDecision.upload});
    expect(find.text('first.jpg'), findsNothing);
    expect(find.text('second.jpg'), findsOneWidget);
  });

  testWidgets('swiping left keeps the asset off the server', (tester) async {
    await pumpView(tester);
    await swipeCard(tester, -500);

    expect(presort.decisions, {first.id: PresortDecision.skip});
  });

  testWidgets('a short slow swipe snaps back without a decision', (tester) async {
    await pumpView(tester);
    await swipeCard(tester, 60);

    expect(presort.decisions, isEmpty);
    expect(find.text('first.jpg'), findsOneWidget);
  });

  testWidgets('buttons decide and undo until everything is sorted', (tester) async {
    await pumpView(tester);
    await tester.tap(find.byIcon(Icons.cloud_upload_rounded));
    await finishSwipe(tester);
    await tester.tap(find.byIcon(Icons.cloud_off_rounded));
    await finishSwipe(tester);

    expect(presort.decisions, {first.id: PresortDecision.upload, second.id: PresortDecision.skip});
    expect(find.byIcon(Icons.check_circle_outline_rounded), findsOneWidget);

    await tester.tap(find.byIcon(Icons.undo_rounded));
    await finishSwipe(tester);
    expect(find.text('second.jpg'), findsOneWidget);
  });

  testWidgets('deferring the only asset shows it again', (tester) async {
    presort = FakePresortNotifier([first]);
    await pumpView(tester);
    await tester.tap(find.byIcon(Icons.schedule_rounded));
    await finishSwipe(tester);

    expect(presort.decisions, isEmpty);
    expect(tester.getCenter(find.text('first.jpg')).dy, inInclusiveRange(0, 600));
  });
}
