import 'dart:async';

import 'package:auto_route/auto_route.dart';
import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/domain/models/asset/base_asset.model.dart';
import 'package:immich_mobile/domain/services/timeline.service.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/extensions/duration_extensions.dart';
import 'package:immich_mobile/extensions/theme_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/asset_viewer/asset_viewer.page.dart';
import 'package:immich_mobile/presentation/widgets/images/full_image.widget.dart';
import 'package:immich_mobile/presentation/widgets/presort/swipe_deck.widget.dart';
import 'package:immich_mobile/providers/backup/presort.provider.dart';
import 'package:immich_mobile/providers/haptic_feedback.provider.dart';
import 'package:immich_mobile/providers/infrastructure/settings.provider.dart';
import 'package:immich_mobile/providers/infrastructure/timeline.provider.dart';
import 'package:immich_mobile/routing/router.dart';
import 'package:immich_mobile/utils/error_handler.dart';
import 'package:immich_mobile/widgets/common/immich_sliver_app_bar.dart';
import 'package:intl/intl.dart';

@RoutePage()
class SwipePage extends StatelessWidget {
  const SwipePage({super.key});

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: CustomScrollView(
        physics: NeverScrollableScrollPhysics(),
        slivers: [
          ImmichSliverAppBar(snap: false, floating: false, pinned: true),
          SliverFillRemaining(hasScrollBody: false, child: PresortView()),
        ],
      ),
    );
  }
}

class PresortView extends ConsumerWidget {
  const PresortView({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isBackupEnabled = ref.watch(appConfigProvider.select((config) => config.backup.enabled));
    final queue = ref.watch(presortQueueProvider);

    return SafeArea(
      top: false,
      child: Column(
        children: [
          if (!isBackupEnabled) const _BackupDisabledBanner(),
          Expanded(
            child: queue.when(
              data: (assets) => _PresortDeck(assets: assets),
              error: (_, _) => Center(child: Text(context.t.scaffold_body_error_occurred)),
              loading: () => const Center(child: CircularProgressIndicator.adaptive()),
            ),
          ),
        ],
      ),
    );
  }
}

class _BackupDisabledBanner extends StatelessWidget {
  const _BackupDisabledBanner();

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: Icon(Icons.cloud_off_rounded, color: context.colorScheme.error),
      title: Text(context.t.presort_backup_disabled, style: context.textTheme.bodyMedium),
      trailing: const Icon(Icons.chevron_right_rounded),
      onTap: () => context.pushRoute(const BackupRoute()),
    );
  }
}

class _PresortDeck extends ConsumerStatefulWidget {
  const _PresortDeck({required this.assets});

  final List<LocalAsset> assets;

  @override
  ConsumerState<_PresortDeck> createState() => _PresortDeckState();
}

class _PresortDeckState extends ConsumerState<_PresortDeck> {
  final _deckKey = GlobalKey<SwipeDeckState>();

  Future<void> _onSwiped(LocalAsset asset, SwipeDirection direction) async {
    ref.read(hapticFeedbackProvider.notifier).selectionClick();
    final presort = ref.read(presortProvider.notifier);
    try {
      switch (direction) {
        case .left:
          await presort.decide(asset, .skip);
        case .right:
          await presort.decide(asset, .upload);
        case .up:
          presort.defer(asset);
      }
    } catch (error, stack) {
      handleError(error, stack: stack, description: 'Failed to save the presort decision');
      rethrow;
    }
  }

  void _openViewer(LocalAsset asset) {
    AssetViewer.setAsset(ref, asset);
    unawaited(
      context.pushRoute(
        AssetViewerRoute(
          initialIndex: 0,
          timelineService: ref.read(timelineFactoryProvider).fromAssets([asset], TimelineOrigin.localAlbum),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final assets = widget.assets;
    final state = ref.watch(presortProvider);
    final hasAssets = assets.isNotEmpty;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
      child: Column(
        children: [
          Expanded(
            child: hasAssets
                ? SwipeDeck(
                    key: _deckKey,
                    leftLabel: context.t.do_not_upload,
                    rightLabel: context.t.upload,
                    onSwiped: (direction) => _onSwiped(assets.first, direction),
                    cards: [
                      for (final asset in assets.take(2))
                        (
                          key: (asset.id, state.deferCount(asset.id)),
                          child: _PresortCard(asset: asset, onTap: () => _openViewer(asset)),
                        ),
                    ],
                  )
                : const _AllSorted(),
          ),
          const SizedBox(height: 12),
          if (hasAssets)
            Text(
              context.t.presort_remaining(count: assets.length),
              style: context.textTheme.bodyMedium?.copyWith(color: context.colorScheme.onSurfaceSecondary),
            ),
          const SizedBox(height: 12),
          _PresortActions(
            onSwipe: hasAssets ? (direction) => unawaited(_deckKey.currentState?.swipe(direction)) : null,
            onUndo: state.history.isEmpty ? null : () => unawaited(ref.read(presortProvider.notifier).undo()),
          ),
        ],
      ),
    );
  }
}

class _PresortCard extends StatelessWidget {
  const _PresortCard({required this.asset, required this.onTap});

  final LocalAsset asset;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final locale = Localizations.localeOf(context).toLanguageTag();
    final createdAt = DateFormat.yMMMd(locale).add_Hm().format(asset.createdAt.toLocal());

    return GestureDetector(
      onTap: onTap,
      child: ClipRRect(
        borderRadius: const BorderRadius.all(Radius.circular(20)),
        child: ColoredBox(
          color: context.colorScheme.surfaceContainerHigh,
          child: Stack(
            fit: StackFit.expand,
            children: [
              LayoutBuilder(
                builder: (_, constraints) => FullImage(asset, size: constraints.biggest, fit: BoxFit.contain),
              ),
              if (asset.isVideo)
                const Center(child: Icon(Icons.play_circle_outline_rounded, color: Colors.white, size: 72)),
              Align(
                alignment: Alignment.bottomCenter,
                child: Container(
                  width: double.infinity,
                  padding: const EdgeInsets.fromLTRB(16, 32, 16, 16),
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [Colors.transparent, Colors.black87],
                    ),
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        asset.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.textTheme.titleMedium?.copyWith(color: Colors.white),
                      ),
                      Text(
                        asset.isVideo ? '$createdAt · ${asset.duration.format()}' : createdAt,
                        style: context.textTheme.bodySmall?.copyWith(color: Colors.white70),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PresortActions extends StatelessWidget {
  const _PresortActions({required this.onSwipe, required this.onUndo});

  final void Function(SwipeDirection direction)? onSwipe;
  final VoidCallback? onUndo;

  @override
  Widget build(BuildContext context) {
    final onSwipe = this.onSwipe;
    VoidCallback? swipe(SwipeDirection direction) => onSwipe == null ? null : () => onSwipe(direction);

    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
      children: [
        IconButton.filledTonal(
          onPressed: swipe(.left),
          tooltip: context.t.do_not_upload,
          iconSize: 32,
          padding: const EdgeInsets.all(16),
          color: context.colorScheme.error,
          icon: const Icon(Icons.cloud_off_rounded),
        ),
        IconButton(onPressed: onUndo, tooltip: context.t.undo, icon: const Icon(Icons.undo_rounded)),
        IconButton(
          onPressed: swipe(.up),
          tooltip: context.t.presort_decide_later,
          icon: const Icon(Icons.schedule_rounded),
        ),
        IconButton.filled(
          onPressed: swipe(.right),
          tooltip: context.t.upload,
          iconSize: 32,
          padding: const EdgeInsets.all(16),
          icon: const Icon(Icons.cloud_upload_rounded),
        ),
      ],
    );
  }
}

class _AllSorted extends StatelessWidget {
  const _AllSorted();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.check_circle_outline_rounded, size: 72, color: context.primaryColor),
          const SizedBox(height: 16),
          Text(context.t.presort_all_sorted, style: context.textTheme.titleLarge),
          const SizedBox(height: 8),
          Text(
            context.t.presort_all_sorted_description,
            textAlign: TextAlign.center,
            style: context.textTheme.bodyMedium?.copyWith(color: context.colorScheme.onSurfaceSecondary),
          ),
        ],
      ),
    );
  }
}
