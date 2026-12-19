import 'dart:async';

import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/constants/enums.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/actions/action.dart';
import 'package:immich_mobile/providers/infrastructure/album.provider.dart';
import 'package:immich_mobile/providers/infrastructure/toast.provider.dart';
import 'package:immich_mobile/utils/error_handler.dart';

final _stateProvider = Provider.family.autoDispose<List<String>?, ActionSource>((ref, source) {
  final assets = ref.watch(assetsActionProvider(source));
  final assetIds = assets.remote().map((asset) => asset.id).toList(growable: false);
  return assetIds.isEmpty ? null : assetIds;
}, dependencies: [assetsActionProvider]);

class RemoveFromAlbumAction extends AssetActionBuilder {
  final String albumId;

  const RemoveFromAlbumAction({required super.source, required this.albumId});

  @override
  ActionItem? create(BuildContext context, WidgetRef ref) {
    final assetIds = ref.watch(_stateProvider(source));
    if (assetIds == null) {
      return null;
    }

    final isMainAlbum = ref.watch(Store.mainAlbums.ids()).valueOrNull?.contains(albumId) ?? false;

    return .new(
      icon: Icons.remove_circle_outline,
      label: isMainAlbum ? context.t.remove_from_main_album : context.t.remove_from_album,
      onAction: () => _remove(context, ref, assetIds, isMainAlbum: isMainAlbum),
    );
  }

  Future<bool> _confirmMainAlbumRemoval(BuildContext context, int count) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(context.t.remove_from_main_album),
        content: Text(context.t.remove_assets_main_album_confirmation(count: count)),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text(context.t.cancel)),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: Text(context.t.remove)),
        ],
      ),
    );
    return confirmed ?? false;
  }

  Future<void> _remove(BuildContext context, WidgetRef ref, List<String> assetIds, {required bool isMainAlbum}) async {
    final albumService = ref.read(remoteAlbumServiceProvider);
    final toastService = ref.read(toastServiceProvider);
    final clearSelection = ref.read(clearSelectionProvider(source));
    final mainAlbums = ref.read(Store.mainAlbums);

    if (isMainAlbum && !await _confirmMainAlbumRemoval(context, assetIds.length)) {
      return;
    }

    try {
      final count = await albumService.removeAssets(albumId: albumId, assetIds: assetIds);
      if (isMainAlbum) {
        unawaited(mainAlbums.refresh());
      }
      if (!context.mounted) {
        return;
      }

      toastService.success(context.t.remove_from_album_action_prompt(count: count));
      clearSelection();
    } catch (error, stack) {
      handleError(error, stack: stack, description: "Failed to remove the assets from the album");
    }
  }
}
