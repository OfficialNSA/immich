import 'package:collection/collection.dart';
import 'package:immich_mobile/domain/models/review.model.dart';

const reviewStrongAlbumScore = 0.35;
const reviewNearMinutes = 90;
const _relatedDayStartHours = 4;

({String parent, String name}) splitFolderPath(String folderPath) {
  final index = folderPath.lastIndexOf('/');
  return index == -1
      ? (parent: '', name: folderPath)
      : (parent: folderPath.substring(0, index), name: folderPath.substring(index + 1));
}

String joinFolderPath(String parent, String name) =>
    [...parent.split('/'), name].map((segment) => segment.trim()).where((segment) => segment.isNotEmpty).join('/');

String toSeriesName(String title) {
  final cleaned = title.replaceAll(RegExp(r'\[[^\]]*\]'), ' ').replaceAll(RegExp(r'\s+'), ' ').trim();
  return cleaned.isEmpty ? title : cleaned;
}

String seriesMeetingFolderPath(String seriesName, String date, String name) {
  final trimmedName = name.trim();
  final year = date.length >= 4 ? date.substring(0, 4) : date;
  return '$year/$seriesName/$date${trimmedName.isEmpty ? '' : ' $trimmedName'}';
}

String _twoDigits(int value) => value.toString().padLeft(2, '0');

String formatIsoDate(DateTime date) =>
    '${date.year.toString().padLeft(4, '0')}-${_twoDigits(date.month)}-${_twoDigits(date.day)}';

String relatedDayOf(DateTime localDateTime) =>
    formatIsoDate(localDateTime.toUtc().subtract(const Duration(hours: _relatedDayStartHours)));

List<({String date, List<ReviewRelatedCandidate> candidates})> groupRelatedByDay(
  Iterable<ReviewRelatedCandidate> candidates,
) {
  final groups = <String, List<ReviewRelatedCandidate>>{};
  for (final candidate in candidates) {
    groups.putIfAbsent(relatedDayOf(candidate.localDateTime), () => []).add(candidate);
  }
  return [for (final entry in groups.entries) (date: entry.key, candidates: entry.value)];
}

class ReviewSourceRoot {
  final String path;
  final String label;

  const ReviewSourceRoot({required this.path, required this.label});
}

List<ReviewSourceRoot> reviewSourceRoots(List<ReviewSource> sources, {required String uploadLabel}) {
  final nameCounts = sources
      .map((source) => source.name)
      .toList()
      .groupFoldBy<String, int>((name) => name, (count, _) => (count ?? 0) + 1);
  return sources
      .map(
        (source) => ReviewSourceRoot(
          path: source.path,
          label: (nameCounts[source.name] == 1 ? source.name : '${source.name} (${source.libraryName ?? uploadLabel})')
              .replaceAll('/', '-'),
        ),
      )
      .sorted((a, b) => b.path.length - a.path.length);
}

String toReviewDisplayPath(String path, List<ReviewSourceRoot> roots) {
  final root = roots.firstWhereOrNull((root) => path == root.path || path.startsWith('${root.path}/'));
  return root == null ? path : root.label + path.substring(root.path.length);
}

class FolderTreeNode {
  final String name;
  final String path;
  final Map<String, FolderTreeNode> _children = {};
  String? sourcePath;

  FolderTreeNode._(this.name, this.path);

  factory FolderTreeNode.root() => FolderTreeNode._('', '');

  factory FolderTreeNode.fromPaths(Iterable<({String displayPath, String sourcePath})> paths) {
    final root = FolderTreeNode.root();
    for (final entry in paths) {
      var node = root;
      for (final segment in entry.displayPath.split('/').where((segment) => segment.isNotEmpty)) {
        node = node._children.putIfAbsent(
          segment,
          () => FolderTreeNode._(segment, node.path.isEmpty ? segment : '${node.path}/$segment'),
        );
      }
      node.sourcePath = entry.sourcePath;
    }
    return root;
  }

  bool get hasAssets => sourcePath != null;

  bool get isEmpty => _children.isEmpty && !hasAssets;

  List<FolderTreeNode> get children => _children.values.sorted((a, b) => a.name.compareTo(b.name));

  FolderTreeNode? traverse(String path) {
    var node = this;
    for (final segment in path.split('/').where((segment) => segment.isNotEmpty)) {
      final child = node._children[segment];
      if (child == null) {
        return null;
      }
      node = child;
    }
    return node;
  }
}

List<String>? reviewIncludedSourcePaths(List<ReviewSource> sources, List<String> excludedPaths) {
  final included = sources.map((source) => source.path).where((path) => !excludedPaths.contains(path)).toList();
  return included.isNotEmpty && included.length < sources.length ? included : null;
}
