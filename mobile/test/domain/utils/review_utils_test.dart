import 'package:flutter_test/flutter_test.dart';
import 'package:immich_mobile/domain/models/review.model.dart';
import 'package:immich_mobile/domain/utils/review.utils.dart';

ReviewRelatedCandidate _candidate(String id, DateTime localDateTime) =>
    ReviewRelatedCandidate(id: id, localDateTime: localDateTime, isSuggested: false, reasons: const []);

void main() {
  group('folder paths', () {
    test('splitFolderPath separates parent and name', () {
      expect(splitFolderPath('2024/Stammtisch/2024-05-03'), (parent: '2024/Stammtisch', name: '2024-05-03'));
      expect(splitFolderPath('Reisen'), (parent: '', name: 'Reisen'));
    });

    test('joinFolderPath trims segments and drops empty ones', () {
      expect(joinFolderPath(' 2024 / ', ' Hochzeit '), '2024/Hochzeit');
      expect(joinFolderPath('', 'Reisen'), 'Reisen');
    });

    test('toSeriesName removes bracketed parts', () {
      expect(toSeriesName('Stammtisch [Raum 2]  Mai'), 'Stammtisch Mai');
      expect(toSeriesName('[nur Klammern]'), '[nur Klammern]');
    });

    test('seriesMeetingFolderPath puts the meeting below the year and series', () {
      expect(seriesMeetingFolderPath('Stammtisch', '2024-05-03', ' Mai '), '2024/Stammtisch/2024-05-03 Mai');
      expect(seriesMeetingFolderPath('Stammtisch', '2024-05-03', ''), '2024/Stammtisch/2024-05-03');
    });
  });

  test('groupRelatedByDay counts the early morning hours to the previous day', () {
    final groups = groupRelatedByDay([
      _candidate('a', DateTime.utc(2024, 5, 3, 22)),
      _candidate('b', DateTime.utc(2024, 5, 4, 2)),
      _candidate('c', DateTime.utc(2024, 5, 4, 9)),
    ]);

    expect(groups.map((group) => group.date), ['2024-05-03', '2024-05-04']);
    expect(groups.first.candidates.map((candidate) => candidate.id), ['a', 'b']);
  });

  group('review sources', () {
    const sources = [
      ReviewSource(path: '/data/upload', name: 'Fotos', count: 3),
      ReviewSource(path: '/mnt/nas/Fotos', name: 'Fotos', libraryName: 'NAS', count: 5),
      ReviewSource(path: '/mnt/nas/Scans', name: 'Scans', libraryName: 'NAS', count: 1),
    ];

    test('reviewSourceRoots disambiguates equal names and prefers longer paths', () {
      final roots = reviewSourceRoots(sources, uploadLabel: 'Upload');
      expect(roots.last.path, '/data/upload');
      expect(roots.map((root) => root.label), containsAll(['Fotos (Upload)', 'Fotos (NAS)', 'Scans']));
      expect(toReviewDisplayPath('/mnt/nas/Fotos/2024/Mai', roots), 'Fotos (NAS)/2024/Mai');
      expect(toReviewDisplayPath('/elsewhere/x', roots), '/elsewhere/x');
    });

    test('reviewIncludedSourcePaths is null unless a real subset is selected', () {
      expect(reviewIncludedSourcePaths(sources, const []), isNull);
      expect(reviewIncludedSourcePaths(sources, sources.map((source) => source.path).toList()), isNull);
      expect(reviewIncludedSourcePaths(sources, const ['/data/upload']), ['/mnt/nas/Fotos', '/mnt/nas/Scans']);
    });
  });

  test('FolderTreeNode builds a tree from display paths', () {
    final root = FolderTreeNode.fromPaths([
      (displayPath: 'Fotos/2024/Mai', sourcePath: '/data/upload/2024/Mai'),
      (displayPath: 'Fotos/2024', sourcePath: '/data/upload/2024'),
    ]);

    final year = root.traverse('Fotos/2024');
    expect(year?.hasAssets, isTrue);
    expect(year?.sourcePath, '/data/upload/2024');
    expect(year?.children.single.path, 'Fotos/2024/Mai');
    expect(root.traverse('Fotos')?.hasAssets, isFalse);
    expect(root.traverse('Fotos/2023'), isNull);
  });
}
