import 'package:auto_route/auto_route.dart';
import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/domain/services/timeline.service.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/bottom_sheet/review_bottom_sheet.widget.dart';
import 'package:immich_mobile/presentation/widgets/review/review_empty_message.widget.dart';
import 'package:immich_mobile/presentation/widgets/review/review_source_filter.widget.dart';
import 'package:immich_mobile/presentation/widgets/timeline/timeline.widget.dart';
import 'package:immich_mobile/providers/infrastructure/review.provider.dart';
import 'package:immich_mobile/providers/infrastructure/timeline.provider.dart';
import 'package:immich_mobile/providers/user.provider.dart';
import 'package:immich_mobile/routing/router.dart';

@RoutePage()
class ReviewPage extends ConsumerWidget {
  const ReviewPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mainAlbumIds = ref.watch(Store.mainAlbums.ids());
    final restriction = ref.watch(reviewAssetRestrictionProvider);

    if (mainAlbumIds.hasError && !mainAlbumIds.hasValue) {
      return Scaffold(
        appBar: AppBar(title: Text(context.t.review)),
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(context.t.scaffold_body_error_occurred),
              const SizedBox(height: 12),
              FilledButton(onPressed: () => ref.read(Store.mainAlbums).refresh(), child: Text(context.t.refresh)),
            ],
          ),
        ),
      );
    }

    if (!mainAlbumIds.hasValue || (restriction.isLoading && !restriction.hasValue)) {
      return Scaffold(
        appBar: AppBar(title: Text(context.t.review)),
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    return ProviderScope(
      overrides: [
        timelineServiceProvider.overrideWith((ref) {
          final user = ref.watch(currentUserProvider);
          final mainAlbumIds = ref.watch(Store.mainAlbums.ids()).valueOrNull;
          final restriction = ref.watch(reviewAssetRestrictionProvider).valueOrNull;
          final factory = ref.watch(timelineFactoryProvider);
          final timelineService = user == null || mainAlbumIds == null
              ? factory.fromAssets(const [], TimelineOrigin.review)
              : factory.unsorted(user.id, mainAlbumIds, restrictToAssetIds: restriction);
          ref.onDispose(timelineService.dispose);
          return timelineService;
        }),
      ],
      child: Timeline(
        appBar: SliverAppBar(
          title: Text(context.t.review),
          floating: true,
          snap: true,
          pinned: true,
          elevation: 0,
          actions: [
            const ReviewSourceFilterButton(),
            IconButton(
              tooltip: context.t.folders,
              icon: const Icon(Icons.folder_outlined),
              onPressed: () => context.pushRoute(ReviewFoldersRoute()),
            ),
          ],
        ),
        topSliverWidget: const ReviewEmptyMessage(),
        bottomSheet: const ReviewBottomSheet(),
      ),
    );
  }
}
