import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/domain/models/main_album.model.dart';
import 'package:immich_mobile/domain/utils/main_album.utils.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';

typedef MainAlbumPick = ({MainAlbum? album});

Future<MainAlbumPick?> showMainAlbumPicker(BuildContext context, {required int count}) {
  return showModalBottomSheet<MainAlbumPick>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (_) => FractionallySizedBox(heightFactor: 0.85, child: MainAlbumPicker(count: count)),
  );
}

class MainAlbumPicker extends ConsumerStatefulWidget {
  final int count;

  const MainAlbumPicker({super.key, required this.count});

  @override
  ConsumerState<MainAlbumPicker> createState() => _MainAlbumPickerState();
}

class _MainAlbumPickerState extends ConsumerState<MainAlbumPicker> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final albums = ref.watch(Store.mainAlbums.all());

    return Padding(
      padding: EdgeInsets.only(bottom: context.viewInsets.bottom),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(context.t.move_to_main_album_count(count: widget.count), style: context.textTheme.titleLarge),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              autofocus: false,
              decoration: InputDecoration(
                prefixIcon: const Icon(Icons.search_rounded),
                hintText: context.t.search_albums,
                border: const OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(24))),
                isDense: true,
              ),
              onChanged: (value) => setState(() => _query = value),
            ),
          ),
          ListTile(
            leading: const Icon(Icons.edit_calendar_outlined),
            title: Text(context.t.create_event),
            onTap: () => Navigator.of(context).pop<MainAlbumPick>((album: null)),
          ),
          const Divider(height: 1),
          Expanded(
            child: albums.when(
              data: (albums) {
                final shown = _query.trim().isEmpty ? sortMainAlbums(albums) : searchMainAlbums(albums, _query);
                return ListView.builder(
                  itemCount: shown.length,
                  itemBuilder: (_, index) {
                    final album = shown[index];
                    return ListTile(
                      leading: Icon(album.isEvent ? Icons.event_outlined : Icons.folder_outlined),
                      title: Text(album.pathLabel),
                      subtitle: Text(context.t.items_count(count: album.assetCount)),
                      onTap: () => Navigator.of(context).pop<MainAlbumPick>((album: album)),
                    );
                  },
                );
              },
              error: (_, _) => Center(child: Text(context.t.scaffold_body_error_occurred)),
              loading: () => const Center(child: CircularProgressIndicator()),
            ),
          ),
        ],
      ),
    );
  }
}
