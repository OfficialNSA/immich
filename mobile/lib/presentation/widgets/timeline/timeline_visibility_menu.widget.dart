import 'dart:async';

import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/providers/infrastructure/settings.provider.dart';

class TimelineVisibilityMenu extends ConsumerWidget {
  const TimelineVisibilityMenu({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final (hideUnsorted, hideNotUploaded) = ref.watch(
      appConfigProvider.select((config) => (config.timeline.hideUnsorted, config.timeline.hideNotUploaded)),
    );
    final settings = ref.watch(settingsProvider);

    return MenuAnchor(
      consumeOutsideTap: true,
      menuChildren: [
        CheckboxMenuButton(
          value: !hideUnsorted,
          closeOnActivate: false,
          onChanged: (_) => unawaited(settings.write(.timelineHideUnsorted, !hideUnsorted)),
          child: Text(context.t.timeline_awaiting_review),
        ),
        CheckboxMenuButton(
          value: !hideNotUploaded,
          closeOnActivate: false,
          onChanged: (_) => unawaited(settings.write(.timelineHideNotUploaded, !hideNotUploaded)),
          child: Text(context.t.timeline_not_uploaded),
        ),
      ],
      builder: (context, controller, _) => IconButton(
        tooltip: context.t.show_in_timeline,
        icon: Icon(hideUnsorted || hideNotUploaded ? Icons.visibility_off_outlined : Icons.visibility_outlined),
        onPressed: () => controller.isOpen ? controller.close() : controller.open(),
      ),
    );
  }
}
