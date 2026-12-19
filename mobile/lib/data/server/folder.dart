import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/server/api_repository.dart';
import 'package:immich_mobile/providers/api.provider.dart';
import 'package:openapi/api.dart';

final folderExclusionApiRepositoryProvider = Provider(
  (ref) => FolderExclusionApiRepository(ref.watch(apiServiceProvider).viewApi),
);

class FolderExclusionApiRepository extends ApiRepository {
  final ViewsApi _api;

  const FolderExclusionApiRepository(this._api);

  Future<List<String>> getExcluded() => checkNull(_api.getExcludedFolders());

  Future<void> exclude(String path) => _api.excludeFolder(FolderExclusionDto(path: path));

  Future<void> include(String path) => _api.includeFolder(FolderExclusionDto(path: path));
}
