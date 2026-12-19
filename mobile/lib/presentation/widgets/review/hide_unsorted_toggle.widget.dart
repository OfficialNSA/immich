import 'dart:async';

import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/providers/infrastructure/settings.provider.dart';

class HideUnsortedToggleButton extends ConsumerWidget {
  const HideUnsortedToggleButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final hideUnsorted = ref.watch(appConfigProvider.select((config) => config.timeline.hideUnsorted));

    return IconButton(
      tooltip: hideUnsorted ? context.t.review_show_in_timeline : context.t.review_hide_in_timeline,
      icon: Icon(hideUnsorted ? Icons.visibility_off_outlined : Icons.visibility_outlined),
      onPressed: () => unawaited(ref.read(settingsProvider).write(.timelineHideUnsorted, !hideUnsorted)),
    );
  }
}
