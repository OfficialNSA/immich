import 'package:auto_route/auto_route.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/constants/locales.dart';
import 'package:immich_mobile/domain/models/settings_key.dart';
import 'package:immich_mobile/generated/codegen_loader.g.dart';
import 'package:immich_mobile/infrastructure/repositories/settings.repository.dart';
import 'package:immich_mobile/routing/router.dart';

import 'presentation_context.dart';

class _TestRouter extends RootStackRouter {
  static AutoRoute _tab(String name) => AutoRoute(
    page: PageInfo(name, builder: (_) => Center(child: Text('page $name'))),
  );

  @override
  List<AutoRoute> get routes => [
    AutoRoute(
      page: TabShellRoute.page,
      initial: true,
      children: [
        _tab(MainTimelineRoute.name),
        _tab(SearchRoute.name),
        _tab(AlbumsRoute.name),
        _tab(LibraryRoute.name),
        _tab(SwipeRoute.name),
      ],
    ),
  ];
}

void main() {
  late PresentationContext context;

  setUp(() async => context = await PresentationContext.create());
  tearDown(() async => await context.dispose());

  testWidgets('the swipe tab follows the presort setting, even while it is open', (tester) async {
    tester.view.physicalSize = const Size(400, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final router = _TestRouter();
    await tester.pumpWidget(
      EasyLocalization(
        supportedLocales: locales.values.toList(),
        path: translationsPath,
        startLocale: locales.values.first,
        fallbackLocale: locales.values.first,
        saveLocale: false,
        assetLoader: const CodegenLoader(),
        child: ProviderScope(
          overrides: context.overrides,
          child: Builder(
            builder: (context) => MaterialApp.router(
              localizationsDelegates: context.localizationDelegates,
              supportedLocales: context.supportedLocales,
              locale: context.locale,
              routerConfig: router.config(),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byType(NavigationDestination), findsNWidgets(4));

    Future<void> setPresort(bool isEnabled) async {
      await tester.runAsync(() => SettingsRepository.instance.write(SettingsKey.backupPresort, isEnabled));
      await tester.pumpAndSettle();
    }

    await setPresort(true);
    expect(find.byType(NavigationDestination), findsNWidgets(5));

    await tester.tap(find.byIcon(Icons.swipe_outlined));
    await tester.pumpAndSettle();
    expect(find.text('page ${SwipeRoute.name}'), findsOneWidget);

    await setPresort(false);
    expect(tester.takeException(), isNull);
    expect(find.byType(NavigationDestination), findsNWidgets(4));
    expect(find.text('page ${MainTimelineRoute.name}'), findsOneWidget);
  });
}
