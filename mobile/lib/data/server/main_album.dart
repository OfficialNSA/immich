import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/server/api_repository.dart';
import 'package:immich_mobile/domain/models/main_album.model.dart';
import 'package:immich_mobile/providers/api.provider.dart';
import 'package:openapi/api.dart';

final mainAlbumApiRepositoryProvider = Provider(
  (ref) => MainAlbumApiRepository(ref.watch(apiServiceProvider).albumsApi),
);

class MainAlbumApiRepository extends ApiRepository {
  final AlbumsApi _api;

  const MainAlbumApiRepository(this._api);

  Future<List<MainAlbum>> getAll() async {
    final response = await checkNull(_api.getAllAlbums());
    return response.map(_toMainAlbum).nonNulls.toList();
  }

  static MainAlbum? _toMainAlbum(AlbumResponseDto dto) {
    final folderPath = dto.folderPath.orElse(null);
    if (folderPath == null) {
      return null;
    }
    return MainAlbum(
      id: dto.id,
      name: dto.albumName,
      folderPath: folderPath,
      assetCount: dto.assetCount,
      thumbnailAssetId: dto.albumThumbnailAssetId,
      startDate: dto.startDate.orElse(null),
      endDate: dto.endDate.orElse(null),
    );
  }
}
