import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/domain/models/main_album.model.dart';
import 'package:immich_mobile/domain/utils/main_album.utils.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/main_album/main_album_card.widget.dart';

class MainAlbumsView extends ConsumerWidget {
  const MainAlbumsView({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return ref
        .watch(Store.mainAlbums.all())
        .when(
          data: (albums) {
            final groups = groupMainAlbums(albums);
            if (groups.isEmpty) {
              return _MainAlbumsMessage(message: context.t.no_main_albums_message);
            }
            return SliverMainAxisGroup(
              slivers: [
                for (final group in groups)
                  MainAlbumGroupSliver(
                    key: ValueKey('main-albums-${group.topFolder}'),
                    title: group.isLibraryRoot ? context.t.library$ : group.topFolder,
                    cards: [
                      for (final entry in group.entries)
                        MainAlbumCard(key: ValueKey(entry.album.id), album: entry.album, label: entry.label),
                    ],
                  ),
                const SliverPadding(padding: EdgeInsets.only(bottom: 64)),
              ],
            );
          },
          error: (_, _) => _MainAlbumsMessage(message: context.t.scaffold_body_error_occurred),
          loading: () => const _MainAlbumsLoading(),
        );
  }
}

class EventsView extends ConsumerWidget {
  const EventsView({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return ref
        .watch(Store.mainAlbums.all())
        .when(
          data: (albums) {
            final groups = groupEvents(albums);
            if (groups.isEmpty) {
              return _MainAlbumsMessage(message: context.t.no_events_message);
            }
            return SliverMainAxisGroup(
              slivers: [
                for (final group in groups)
                  MainAlbumGroupSliver(
                    key: ValueKey('events-${group.year}'),
                    title: group.year,
                    cards: [
                      for (final entry in group.entries)
                        MainAlbumCard(key: ValueKey(entry.album.id), album: entry.album, label: _label(context, entry)),
                    ],
                  ),
                const SliverPadding(padding: EdgeInsets.only(bottom: 64)),
              ],
            );
          },
          error: (_, _) => _MainAlbumsMessage(message: context.t.scaffold_body_error_occurred),
          loading: () => const _MainAlbumsLoading(),
        );
  }

  static String _label(BuildContext context, EventEntry entry) {
    final meetingCount = entry.meetingCount;
    return meetingCount == null
        ? entry.album.name
        : context.t.series_album_name(name: entry.album.name, count: meetingCount);
  }
}

class _MainAlbumsMessage extends StatelessWidget {
  final String message;

  const _MainAlbumsMessage({required this.message});

  @override
  Widget build(BuildContext context) {
    return SliverToBoxAdapter(
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Text(message, textAlign: TextAlign.center),
      ),
    );
  }
}

class _MainAlbumsLoading extends StatelessWidget {
  const _MainAlbumsLoading();

  @override
  Widget build(BuildContext context) {
    return const SliverToBoxAdapter(
      child: Padding(
        padding: EdgeInsets.all(24.0),
        child: Center(child: CircularProgressIndicator()),
      ),
    );
  }
}
