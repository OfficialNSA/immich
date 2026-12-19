import 'package:auto_route/auto_route.dart';
import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/constants/enums.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/actions/action.dart';
import 'package:immich_mobile/providers/user.provider.dart';
import 'package:immich_mobile/routing/router.dart';

final ownedSelectionIdsProvider = Provider.family.autoDispose<List<String>?, ActionSource>((ref, source) {
  final isAdmin = ref.watch(authUserProvider.select((user) => user.isAdmin));
  if (!isAdmin) {
    return null;
  }

  final selectedCount = ref.watch(assetsActionProvider(source)).length;
  final owned = ref.watch(ownedAssetsActionProvider(source));
  if (selectedCount == 0 || owned.length != selectedCount) {
    return null;
  }

  return owned.map((asset) => asset.id).toList(growable: false);
}, dependencies: [assetsActionProvider, ownedAssetsActionProvider]);

class ReviewAnalyzeAction extends AssetActionBuilder {
  const ReviewAnalyzeAction({required super.source});

  @override
  ActionItem? create(BuildContext context, WidgetRef ref) {
    final assetIds = ref.watch(ownedSelectionIdsProvider(source));
    if (assetIds == null) {
      return null;
    }

    return .new(
      icon: Icons.auto_awesome_outlined,
      label: context.t.review_analyze,
      onAction: () => _analyze(context, ref, assetIds),
    );
  }

  Future<void> _analyze(BuildContext context, WidgetRef ref, List<String> assetIds) async {
    final clearSelection = ref.read(clearSelectionProvider(source));
    final isSorted = await context.pushRoute<bool>(ReviewAnalyzeRoute(assetIds: assetIds));
    if (isSorted ?? false) {
      clearSelection();
    }
  }
}
