import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/timeline/timeline.state.dart';

class ReviewEmptyMessage extends ConsumerWidget {
  const ReviewEmptyMessage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isEmpty = ref.watch(timelineSegmentProvider.select((segments) => segments.valueOrNull?.isEmpty ?? false));
    if (!isEmpty) {
      return const SliverToBoxAdapter(child: SizedBox.shrink());
    }

    return SliverPadding(
      padding: const EdgeInsets.all(32),
      sliver: SliverToBoxAdapter(child: Text(context.t.review_empty_message, textAlign: TextAlign.center)),
    );
  }
}
