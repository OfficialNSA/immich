import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/domain/models/review.model.dart';
import 'package:immich_mobile/domain/utils/review.utils.dart';
import 'package:immich_mobile/providers/infrastructure/settings.provider.dart';

final reviewSourcesProvider = Provider.autoDispose<List<ReviewSource>>(
  (ref) => ref.watch(Store.review.sources()).valueOrNull ?? const [],
);

final reviewIncludedSourcePathsProvider = Provider.autoDispose<List<String>?>((ref) {
  final excludedPaths = ref.watch(appConfigProvider.select((config) => config.review.excludedSources));
  return reviewIncludedSourcePaths(ref.watch(reviewSourcesProvider), excludedPaths);
});

final reviewAssetRestrictionProvider = FutureProvider.autoDispose<Set<String>?>(
  (ref) => ref.watch(Store.review.unsortedIdsIn(ref.watch(reviewIncludedSourcePathsProvider)).future),
);
