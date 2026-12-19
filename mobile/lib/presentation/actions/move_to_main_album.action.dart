import 'dart:async';

import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/actions/action.dart';
import 'package:immich_mobile/presentation/actions/review_analyze.action.dart';
import 'package:immich_mobile/presentation/widgets/main_album/create_event_dialog.widget.dart';
import 'package:immich_mobile/presentation/widgets/main_album/main_album_picker.widget.dart';
import 'package:immich_mobile/providers/infrastructure/album.provider.dart';
import 'package:immich_mobile/providers/infrastructure/toast.provider.dart';
import 'package:immich_mobile/utils/error_handler.dart';

class MoveToMainAlbumAction extends AssetActionBuilder {
  const MoveToMainAlbumAction({required super.source});

  @override
  ActionItem? create(BuildContext context, WidgetRef ref) {
    final assetIds = ref.watch(ownedSelectionIdsProvider(source));
    if (assetIds == null) {
      return null;
    }

    return .new(
      icon: Icons.drive_file_move_outline,
      label: context.t.move_to_main_album,
      onAction: () => _move(context, ref, assetIds),
    );
  }

  Future<void> _move(BuildContext context, WidgetRef ref, List<String> assetIds) async {
    final clearSelection = ref.read(clearSelectionProvider(source));
    final albumNotifier = ref.read(remoteAlbumProvider.notifier);
    final mainAlbums = ref.read(Store.mainAlbums);
    final toastService = ref.read(toastServiceProvider);

    final pick = await showMainAlbumPicker(context, count: assetIds.length);
    if (pick == null || !context.mounted) {
      return;
    }

    final album = pick.album;
    if (album == null) {
      if (await createEventWithDialog(context, ref, assetIds: assetIds)) {
        clearSelection();
      }
      return;
    }

    try {
      final result = await albumNotifier.addAssets(album.id, assetIds);
      unawaited(mainAlbums.refresh());
      if (!context.mounted) {
        return;
      }
      toastService.success(context.t.assets_added_to_album_count(count: result.added));
      clearSelection();
    } catch (error, stack) {
      handleError(error, stack: stack, description: 'Failed to move assets to main album');
    }
  }
}
