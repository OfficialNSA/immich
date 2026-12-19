import 'package:flutter_test/flutter_test.dart';
import 'package:immich_mobile/domain/models/main_album.model.dart';
import 'package:immich_mobile/domain/utils/main_album.utils.dart';

MainAlbum _album(String folderPath, {String? name}) => MainAlbum(
  id: folderPath,
  name: name ?? folderPath.split('/').last,
  folderPath: folderPath,
  assetCount: 1,
);

void main() {
  group('MainAlbum', () {
    test('detects events and meetings from the folder path', () {
      final event = _album('2024/2024-05-01 Hochzeit');
      final meeting = _album('2024/Stammtisch/2024-05-03 Mai');
      final plain = _album('Reisen/Italien');

      expect(event.isEvent, isTrue);
      expect(event.isMeeting, isFalse);
      expect(event.eventDate, '2024-05-01');
      expect(meeting.isMeeting, isTrue);
      expect(meeting.isEvent, isTrue);
      expect(meeting.seriesPath, '2024/Stammtisch');
      expect(meeting.eventDate, '2024-05-03');
      expect(plain.isEvent, isFalse);
      expect(plain.eventDate, isEmpty);
    });

    test('rejects event dates that do not match the year folder', () {
      expect(_album('2024/2023-05-01 Hochzeit').isEvent, isFalse);
      expect(_album('2024/Stammtisch/2023-05-03').isMeeting, isFalse);
    });

    test('only folders below a top folder are renamable', () {
      expect(_album('Reisen/Italien').isRenamable, isTrue);
      expect(_album('Reisen').isRenamable, isFalse);
      expect(_album(mainAlbumRootFolder, name: 'Bibliothek').isRenamable, isFalse);
    });

    test('labels', () {
      expect(_album('Reisen/Italien/Rom').pathLabel, 'Reisen / Italien / Rom');
      expect(_album('Reisen/Italien/Rom').groupLabel, 'Italien / Rom');
      expect(_album('Reisen/Italien', name: 'Italien').groupLabel, 'Italien');
      expect(_album(mainAlbumRootFolder, name: 'Bibliothek').pathLabel, 'Bibliothek');
    });
  });

  group('compareTopFolders', () {
    test('sorts years descending, then other folders, then the library root', () {
      final folders = ['Reisen', mainAlbumRootFolder, '2023', 'Familie', '2025'];
      folders.sort(compareTopFolders);
      expect(folders, ['2025', '2023', 'Familie', 'Reisen', mainAlbumRootFolder]);
    });
  });

  group('groupMainAlbums', () {
    test('groups by top folder and leaves out meetings', () {
      final groups = groupMainAlbums([
        _album('Reisen/Italien'),
        _album('2024/2024-05-01 Hochzeit'),
        _album('2024/Stammtisch', name: 'Stammtisch'),
        _album('2024/Stammtisch/2024-05-03 Mai'),
        _album(mainAlbumRootFolder, name: 'Bibliothek'),
      ]);

      expect(groups.map((group) => group.topFolder), ['2024', 'Reisen', mainAlbumRootFolder]);
      expect(groups.first.entries.map((entry) => entry.album.folderPath), [
        '2024/2024-05-01 Hochzeit',
        '2024/Stammtisch',
      ]);
      expect(groups.last.isLibraryRoot, isTrue);
    });
  });

  group('groupEvents', () {
    test('combines meetings into their series and groups by year, newest first', () {
      final series = _album('2024/Stammtisch', name: 'Stammtisch');
      final groups = groupEvents([
        _album('2023/2023-12-24 Weihnachten'),
        _album('2024/2024-05-01 Hochzeit'),
        series,
        _album('2024/Stammtisch/2024-03-01 März'),
        _album('2024/Stammtisch/2024-06-07 Juni'),
        _album('Reisen/Italien'),
      ]);

      expect(groups.map((group) => group.year), ['2024', '2023']);
      final latest = groups.first.entries.first;
      expect(latest.album, series);
      expect(latest.isSeries, isTrue);
      expect(latest.meetingCount, 2);
      expect(latest.date, '2024-06-07');
      expect(groups.first.entries.last.album.folderPath, '2024/2024-05-01 Hochzeit');
      expect(groups.last.entries.single.isSeries, isFalse);
    });
  });

  test('seriesMeetings returns the meetings of a series', () {
    final series = _album('2024/Stammtisch');
    final meeting = _album('2024/Stammtisch/2024-03-01');
    expect(seriesMeetings(series, [series, meeting, _album('2024/2024-05-01')]), [meeting]);
  });

  test('searchMainAlbums matches the path label case-insensitively', () {
    final albums = [_album('Reisen/Italien'), _album('Reisen/Spanien'), _album('Familie/Oma')];
    expect(searchMainAlbums(albums, ' italien ').map((album) => album.folderPath), ['Reisen/Italien']);
    expect(searchMainAlbums(albums, 'reisen').length, 2);
  });
}
