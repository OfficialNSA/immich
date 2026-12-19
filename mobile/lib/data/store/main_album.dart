import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/server/main_album.dart';
import 'package:immich_mobile/data/store/util/cache.dart';
import 'package:immich_mobile/domain/models/main_album.model.dart';

extension type const MainAlbumStore._(Provider<MainAlbumMutations> _provider) implements Provider<MainAlbumMutations> {
  static final MainAlbumStore instance = MainAlbumStore._(Provider((ref) => MainAlbumMutations._(ref)));

  FutureProvider<List<MainAlbum>> all() => _allProvider;

  FutureProvider<Set<String>> ids() => _idsProvider;

  AutoDisposeFutureProviderFamily<MainAlbum?, String> get byId => _byIdProvider;
}

final _allProvider = FutureProvider<List<MainAlbum>>((ref) => ref.watch(mainAlbumApiRepositoryProvider).getAll());

final _idsProvider = FutureProvider<Set<String>>((ref) async {
  final albums = await ref.watch(_allProvider.future);
  return albums.map((album) => album.id).toSet();
});

final _byIdProvider = FutureProvider.autoDispose.family<MainAlbum?, String>((ref, albumId) async {
  final albums = await ref.watch(_allProvider.future);
  return albums.where((album) => album.id == albumId).firstOrNull;
});

class MainAlbumMutations extends StoreMutations {
  const MainAlbumMutations._(super.ref);

  Future<List<MainAlbum>> refresh() {
    invalidate(_allProvider);
    return read(_allProvider.future);
  }
}
