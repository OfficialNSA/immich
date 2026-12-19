import 'dart:convert';

import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/server/review.dart';
import 'package:immich_mobile/data/store/main_album.dart';
import 'package:immich_mobile/data/store/util/cache.dart';
import 'package:immich_mobile/domain/models/asset/base_asset.model.dart';
import 'package:immich_mobile/domain/models/review.model.dart';

extension type const ReviewStore._(Provider<ReviewMutations> _provider) implements Provider<ReviewMutations> {
  static final ReviewStore instance = ReviewStore._(Provider((ref) => ReviewMutations._(ref)));

  AutoDisposeFutureProvider<List<ReviewSource>> sources() => _sourcesProvider;

  AutoDisposeFutureProvider<List<String>> folders() => _foldersProvider;

  AutoDisposeFutureProviderFamily<List<BaseAsset>, String> get folderAssets => _folderAssetsProvider;

  AutoDisposeFutureProviderFamily<String?, String> get caption => _captionProvider;

  AutoDisposeFutureProvider<Set<String>?> unsortedIdsIn(List<String>? folderPaths) =>
      _unsortedIdsProvider(folderPaths == null ? null : jsonEncode([...folderPaths]..sort()));
}

final _sourcesProvider = FutureProvider.autoDispose<List<ReviewSource>>(
  (ref) => ref.watch(reviewApiRepositoryProvider).getSources(),
);

final _foldersProvider = FutureProvider.autoDispose<List<String>>(
  (ref) => ref.watch(reviewApiRepositoryProvider).getFolders(),
);

final _folderAssetsProvider = FutureProvider.autoDispose.family<List<BaseAsset>, String>(
  (ref, path) => ref.watch(reviewApiRepositoryProvider).getFolderAssets(path),
);

final _captionProvider = FutureProvider.autoDispose.family<String?, String>(
  (ref, assetId) => ref.watch(reviewApiRepositoryProvider).getCaption(assetId),
);

final _unsortedIdsProvider = FutureProvider.autoDispose.family<Set<String>?, String?>((ref, encodedFolderPaths) async {
  if (encodedFolderPaths == null) {
    return null;
  }
  final folderPaths = (jsonDecode(encodedFolderPaths) as List<dynamic>).cast<String>();
  return ref.watch(reviewApiRepositoryProvider).getUnsortedAssetIds(folderPaths);
});

class ReviewMutations extends StoreMutations {
  const ReviewMutations._(super.ref);

  Future<ReviewAnalysis> analyze(List<String> assetIds) => read(reviewApiRepositoryProvider).analyze(assetIds);

  Future<int> prepare(List<String> assetIds) => read(reviewApiRepositoryProvider).prepare(assetIds);

  Future<ReviewSeries> searchSeries(List<String> assetIds, String seriesName) =>
      read(reviewApiRepositoryProvider).searchSeries(assetIds, seriesName);

  Future<ReviewRelated> searchRelated(List<String> assetIds, String folderPath) =>
      read(reviewApiRepositoryProvider).searchRelated(assetIds, folderPath);

  Future<ReviewSortResult> sort(List<String> assetIds, String folderPath) async {
    final result = await read(reviewApiRepositoryProvider).sort(assetIds, folderPath);
    await _afterSort();
    return result;
  }

  Future<ReviewSortResult> sortSeries(String seriesName, List<ReviewSeriesMeeting> meetings) async {
    final result = await read(reviewApiRepositoryProvider).sortSeries(seriesName, meetings);
    await _afterSort();
    return result;
  }

  Future<void> _afterSort() async {
    invalidate(_sourcesProvider);
    invalidate(_foldersProvider);
    invalidate(_folderAssetsProvider);
    invalidate(_unsortedIdsProvider);
    await read(MainAlbumStore.instance).refresh();
  }
}
