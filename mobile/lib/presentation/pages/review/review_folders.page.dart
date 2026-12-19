import 'package:auto_route/auto_route.dart';
import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/domain/models/asset/base_asset.model.dart';
import 'package:immich_mobile/domain/models/review.model.dart';
import 'package:immich_mobile/domain/services/timeline.service.dart';
import 'package:immich_mobile/domain/utils/review.utils.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/bottom_sheet/review_bottom_sheet.widget.dart';
import 'package:immich_mobile/presentation/widgets/timeline/timeline.widget.dart';
import 'package:immich_mobile/providers/infrastructure/review.provider.dart';
import 'package:immich_mobile/providers/infrastructure/timeline.provider.dart';
import 'package:immich_mobile/routing/router.dart';

@RoutePage()
class ReviewFoldersPage extends ConsumerWidget {
  final String path;

  const ReviewFoldersPage({super.key, this.path = ''});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final folders = ref.watch(Store.review.folders());
    final sources = ref.watch(reviewSourcesProvider);
    final title = path.isEmpty ? context.t.folders : path.split('/').last;

    return folders.when(
      data: (folders) {
        final node = _buildTree(context, folders, sources).traverse(path);
        if (node == null) {
          return _ReviewFoldersMessage(title: title, message: context.t.folder_not_found);
        }

        final sourcePath = node.sourcePath;
        if (sourcePath == null) {
          return Scaffold(
            appBar: AppBar(title: Text(title)),
            body: node.children.isEmpty
                ? Center(child: Text(context.t.review_empty_message, textAlign: TextAlign.center))
                : ListView(children: [_ReviewFolderList(children: node.children)]),
          );
        }

        return _ReviewFolderAssets(title: title, sourcePath: sourcePath, children: node.children);
      },
      error: (_, _) => _ReviewFoldersMessage(title: title, message: context.t.scaffold_body_error_occurred),
      loading: () => Scaffold(
        appBar: AppBar(title: Text(title)),
        body: const Center(child: CircularProgressIndicator()),
      ),
    );
  }

  static FolderTreeNode _buildTree(BuildContext context, List<String> folders, List<ReviewSource> sources) {
    final roots = reviewSourceRoots(sources, uploadLabel: context.t.review_source_upload);
    return FolderTreeNode.fromPaths(
      folders.map((folder) => (displayPath: toReviewDisplayPath(folder, roots), sourcePath: folder)),
    );
  }
}

class _ReviewFolderAssets extends ConsumerWidget {
  final String title;
  final String sourcePath;
  final List<FolderTreeNode> children;

  const _ReviewFolderAssets({required this.title, required this.sourcePath, required this.children});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final assets = ref.watch(Store.review.folderAssets(sourcePath));

    return assets.when(
      data: (assets) => ProviderScope(
        overrides: [
          timelineServiceProvider.overrideWith((ref) {
            final timelineService = ref
                .watch(timelineFactoryProvider)
                .fromAssets(List<BaseAsset>.of(assets), TimelineOrigin.review);
            ref.onDispose(timelineService.dispose);
            return timelineService;
          }),
        ],
        child: Timeline(
          appBar: SliverAppBar(title: Text(title), floating: true, snap: true, pinned: true, elevation: 0),
          topSliverWidget: SliverToBoxAdapter(child: _ReviewFolderList(children: children)),
          bottomSheet: const ReviewBottomSheet(),
        ),
      ),
      error: (_, _) => _ReviewFoldersMessage(title: title, message: context.t.scaffold_body_error_occurred),
      loading: () => Scaffold(
        appBar: AppBar(title: Text(title)),
        body: const Center(child: CircularProgressIndicator()),
      ),
    );
  }
}

class _ReviewFolderList extends StatelessWidget {
  final List<FolderTreeNode> children;

  const _ReviewFolderList({required this.children});

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final child in children)
          ListTile(
            leading: const Icon(Icons.folder_rounded),
            title: Text(child.name),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => context.pushRoute(ReviewFoldersRoute(path: child.path)),
          ),
      ],
    );
  }
}

class _ReviewFoldersMessage extends StatelessWidget {
  final String title;
  final String message;

  const _ReviewFoldersMessage({required this.title, required this.message});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(message, textAlign: TextAlign.center),
        ),
      ),
    );
  }
}
