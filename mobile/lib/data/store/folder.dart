import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/server/folder.dart';
import 'package:immich_mobile/data/store/util/cache.dart';

extension type const FolderStore._(Provider<FolderMutations> _provider) implements Provider<FolderMutations> {
  static final FolderStore instance = FolderStore._(Provider((ref) => FolderMutations._(ref)));

  AutoDisposeFutureProvider<List<String>> excluded() => _excludedProvider;
}

final _excludedProvider = FutureProvider.autoDispose<List<String>>(
  (ref) => ref.watch(folderExclusionApiRepositoryProvider).getExcluded(),
);

class FolderMutations extends StoreMutations {
  const FolderMutations._(super.ref);

  Future<void> exclude(String path) async {
    await read(folderExclusionApiRepositoryProvider).exclude(path);
    invalidate(_excludedProvider);
  }

  Future<void> include(String path) async {
    await read(folderExclusionApiRepositoryProvider).include(path);
    invalidate(_excludedProvider);
  }
}
