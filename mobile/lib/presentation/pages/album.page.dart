import 'dart:async';

import 'package:auto_route/auto_route.dart';
import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/album/album_selector.widget.dart';
import 'package:immich_mobile/presentation/widgets/main_album/create_event_dialog.widget.dart';
import 'package:immich_mobile/presentation/widgets/main_album/main_albums_view.widget.dart';
import 'package:immich_mobile/providers/infrastructure/album.provider.dart';
import 'package:immich_mobile/providers/user.provider.dart';
import 'package:immich_mobile/routing/router.dart';
import 'package:immich_mobile/widgets/common/immich_sliver_app_bar.dart';

enum _AlbumsView { main, events, secondary }

@RoutePage()
class AlbumsPage extends ConsumerStatefulWidget {
  const AlbumsPage({super.key});

  @override
  ConsumerState<AlbumsPage> createState() => _AlbumsPageState();
}

class _AlbumsPageState extends ConsumerState<AlbumsPage> {
  final ScrollController _scrollController = ScrollController();
  _AlbumsView _view = _AlbumsView.main;

  Future<void> onRefresh() async {
    await Future.wait([ref.read(remoteAlbumProvider.notifier).refresh(), ref.read(Store.mainAlbums).refresh()]);
  }

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final albumCount = ref.watch(remoteAlbumProvider.select((state) => state.albums.length));
    final isAdmin = ref.watch(currentUserProvider.select((user) => user?.isAdmin ?? false));
    final showScrollbar = albumCount > 20;

    final scrollView = CustomScrollView(
      controller: _scrollController,
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        ImmichSliverAppBar(
          snap: false,
          floating: false,
          pinned: true,
          actions: [
            if (_view == _AlbumsView.secondary)
              IconButton(
                onPressed: () => context.pushRoute(const CreateAlbumRoute()),
                icon: const Icon(Icons.add_rounded),
              )
            else if (isAdmin)
              IconButton(
                tooltip: context.t.create_event,
                onPressed: () => createEventWithDialog(context, ref),
                icon: const Icon(Icons.edit_calendar_outlined),
              ),
          ],
          showUploadButton: false,
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          sliver: SliverToBoxAdapter(
            child: SegmentedButton<_AlbumsView>(
              showSelectedIcon: false,
              segments: [
                ButtonSegment(value: _AlbumsView.main, label: Text(context.t.main_albums)),
                ButtonSegment(value: _AlbumsView.events, label: Text(context.t.events)),
                ButtonSegment(value: _AlbumsView.secondary, label: Text(context.t.secondary_albums)),
              ],
              selected: {_view},
              onSelectionChanged: (selection) => setState(() => _view = selection.first),
            ),
          ),
        ),
        switch (_view) {
          _AlbumsView.main => const MainAlbumsView(),
          _AlbumsView.events => const EventsView(),
          _AlbumsView.secondary => AlbumSelector(
            onAlbumSelected: (album) {
              unawaited(context.router.push(RemoteAlbumRoute(album: album)));
            },
          ),
        },
      ],
    );

    return RefreshIndicator(
      onRefresh: onRefresh,
      edgeOffset: 100,
      child: showScrollbar
          ? RawScrollbar(
              controller: _scrollController,
              interactive: true,
              thickness: 8,
              radius: const Radius.circular(4),
              thumbVisibility: false,
              thumbColor: context.colorScheme.primary,
              crossAxisMargin: 4,
              mainAxisMargin: 60,
              minThumbLength: 40,
              child: scrollView,
            )
          : scrollView,
    );
  }
}
