import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/domain/models/asset/base_asset.model.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/extensions/theme_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';

class CaptionDetails extends ConsumerWidget {
  final BaseAsset asset;

  const CaptionDetails({super.key, required this.asset});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asset = this.asset;
    if (asset is! RemoteAsset) {
      return const SizedBox.shrink();
    }

    final caption = ref.watch(Store.review.caption(asset.id)).valueOrNull;
    if (caption == null || caption.isEmpty) {
      return const SizedBox.shrink();
    }

    final mutedColor = context.colorScheme.onSurfaceSecondary;
    return Tooltip(
      message: context.t.image_caption,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.notes_rounded, size: 20, color: mutedColor),
            const SizedBox(width: 12),
            Expanded(
              child: Text(caption, style: context.textTheme.bodyMedium?.copyWith(color: mutedColor)),
            ),
          ],
        ),
      ),
    );
  }
}
