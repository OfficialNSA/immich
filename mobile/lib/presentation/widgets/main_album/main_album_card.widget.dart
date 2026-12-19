import 'package:auto_route/auto_route.dart';
import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/domain/models/main_album.model.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/extensions/datetime_extensions.dart';
import 'package:immich_mobile/extensions/theme_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/images/thumbnail.widget.dart';
import 'package:immich_mobile/providers/infrastructure/album.provider.dart';
import 'package:immich_mobile/routing/router.dart';
import 'package:immich_mobile/widgets/common/immich_toast.dart';
import 'package:intl/intl.dart';

Future<void> openRemoteAlbumById(BuildContext context, WidgetRef ref, String albumId) async {
  final albumService = ref.read(remoteAlbumServiceProvider);
  final albumNotifier = ref.read(remoteAlbumProvider.notifier);
  var album = await albumService.get(albumId);
  if (album == null) {
    await albumNotifier.refresh();
    album = await albumService.get(albumId);
  }

  if (!context.mounted) {
    return;
  }

  if (album == null) {
    ImmichToast.show(context: context, msg: context.t.scaffold_body_error_occurred, toastType: ToastType.error);
    return;
  }

  await context.pushRoute(RemoteAlbumRoute(album: album));
}

String formatMainAlbumDateRange(MainAlbum album) {
  final startDate = album.startDate;
  final endDate = album.endDate;
  if (startDate == null) {
    return '';
  }
  final format = DateFormat.yMMMd(resolvedDateTimeLocale());
  final start = format.format(startDate.toLocal());
  if (endDate == null) {
    return start;
  }
  final end = format.format(endDate.toLocal());
  return start == end ? start : '$start – $end';
}

class MainAlbumCard extends ConsumerWidget {
  final MainAlbum album;
  final String label;

  const MainAlbumCard({super.key, required this.album, required this.label});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final thumbnailAssetId = album.thumbnailAssetId;
    final details = [
      formatMainAlbumDateRange(album),
      context.t.items_count(count: album.assetCount),
    ].where((part) => part.isNotEmpty).join(' • ');

    return GestureDetector(
      onTap: () => openRemoteAlbumById(context, ref, album.id),
      child: Card(
        elevation: 0,
        color: context.colorScheme.surfaceBright,
        shape: RoundedRectangleBorder(
          borderRadius: const BorderRadius.all(Radius.circular(16)),
          side: BorderSide(color: context.colorScheme.onSurface.withAlpha(25), width: 1),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              flex: 2,
              child: ClipRRect(
                borderRadius: const BorderRadius.vertical(top: Radius.circular(15)),
                child: SizedBox(
                  width: double.infinity,
                  child: thumbnailAssetId == null
                      ? ColoredBox(
                          color: context.colorScheme.surfaceContainerHighest,
                          child: const Icon(Icons.photo_album_rounded, size: 40, color: Colors.grey),
                        )
                      : Thumbnail.remote(remoteId: thumbnailAssetId, thumbhash: ''),
                ),
              ),
            ),
            Expanded(
              flex: 1,
              child: Padding(
                padding: const EdgeInsets.all(12.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    Text(
                      label,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: context.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w600),
                    ),
                    Text(
                      details,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.textTheme.labelMedium?.copyWith(color: context.colorScheme.onSurfaceSecondary),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class MainAlbumGroupSliver extends StatefulWidget {
  final String title;
  final List<Widget> cards;

  const MainAlbumGroupSliver({super.key, required this.title, required this.cards});

  @override
  State<MainAlbumGroupSliver> createState() => _MainAlbumGroupSliverState();
}

class _MainAlbumGroupSliverState extends State<MainAlbumGroupSliver> {
  bool _isCollapsed = false;

  @override
  Widget build(BuildContext context) {
    return SliverMainAxisGroup(
      slivers: [
        SliverToBoxAdapter(
          child: InkWell(
            onTap: () => setState(() => _isCollapsed = !_isCollapsed),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 16, 16, 8),
              child: Row(
                children: [
                  AnimatedRotation(
                    turns: _isCollapsed ? 0 : 0.25,
                    duration: const Duration(milliseconds: 200),
                    child: const Icon(Icons.chevron_right_rounded),
                  ),
                  const SizedBox(width: 4),
                  Flexible(
                    child: Text(
                      widget.title,
                      overflow: TextOverflow.ellipsis,
                      style: context.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    '(${context.t.albums_count(count: widget.cards.length)})',
                    style: context.textTheme.labelLarge?.copyWith(color: context.colorScheme.onSurfaceSecondary),
                  ),
                ],
              ),
            ),
          ),
        ),
        if (!_isCollapsed)
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: 16.0),
            sliver: SliverGrid(
              gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                maxCrossAxisExtent: 250,
                mainAxisSpacing: 4,
                crossAxisSpacing: 4,
                childAspectRatio: .7,
              ),
              delegate: SliverChildListDelegate(widget.cards),
            ),
          ),
      ],
    );
  }
}
