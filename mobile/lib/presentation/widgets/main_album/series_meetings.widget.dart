import 'package:collection/collection.dart';
import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/domain/models/main_album.model.dart';
import 'package:immich_mobile/domain/utils/main_album.utils.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/extensions/theme_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/main_album/main_album_card.widget.dart';

class SeriesMeetingsSliver extends ConsumerWidget {
  final String albumId;

  const SeriesMeetingsSliver({super.key, required this.albumId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final albums = ref.watch(Store.mainAlbums.all()).valueOrNull ?? const <MainAlbum>[];
    final series = albums.where((album) => album.id == albumId).firstOrNull;
    final meetings = series == null
        ? const <MainAlbum>[]
        : seriesMeetings(series, albums).sorted((a, b) => b.eventDate.compareTo(a.eventDate));

    if (meetings.isEmpty) {
      return const SliverToBoxAdapter(child: SizedBox.shrink());
    }

    return SliverToBoxAdapter(
      child: Padding(
        padding: const EdgeInsets.only(top: 8, bottom: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Text(
                context.t.series_meetings(count: meetings.length),
                style: context.textTheme.labelLarge?.copyWith(color: context.colorScheme.onSurfaceSecondary),
              ),
            ),
            SizedBox(
              height: 220,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                itemCount: meetings.length,
                separatorBuilder: (_, _) => const SizedBox(width: 4),
                itemBuilder: (_, index) => SizedBox(
                  width: 160,
                  child: MainAlbumCard(album: meetings[index], label: meetings[index].name),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
