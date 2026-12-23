import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:immich_mobile/infrastructure/repositories/settings.repository.dart';
import 'package:immich_mobile/presentation/widgets/timeline/timeline_visibility_menu.widget.dart';

import 'presentation_context.dart';

void main() {
  late PresentationContext context;

  setUp(() async => context = await PresentationContext.create());
  tearDown(() async => await context.dispose());

  testWidgets('each entry toggles its own filter and the menu stays open', (tester) async {
    await tester.pumpTestWidget(context, const TimelineVisibilityMenu());
    await tester.tap(find.byIcon(Icons.visibility_outlined));
    await tester.pumpAndSettle();

    Future<void> toggle(int index) async {
      await tester.tap(find.byType(CheckboxMenuButton).at(index));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pumpAndSettle();
    }

    await toggle(1);
    var timeline = SettingsRepository.instance.appConfig.timeline;
    expect((timeline.hideUnsorted, timeline.hideNotUploaded), (false, true));
    expect(find.byIcon(Icons.visibility_off_outlined), findsOneWidget);

    await toggle(0);
    timeline = SettingsRepository.instance.appConfig.timeline;
    expect((timeline.hideUnsorted, timeline.hideNotUploaded), (true, true));

    await toggle(1);
    await toggle(0);
    expect(find.byIcon(Icons.visibility_outlined), findsOneWidget);
  });
}
