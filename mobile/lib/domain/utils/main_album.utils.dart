import 'package:collection/collection.dart';
import 'package:immich_mobile/domain/models/main_album.model.dart';

final _yearFolderPattern = RegExp(r'^\d{4}$');

int _groupRank(String topFolder) {
  if (_yearFolderPattern.hasMatch(topFolder)) {
    return 1;
  }
  return topFolder == mainAlbumRootFolder ? 3 : 2;
}

int compareTopFolders(String a, String b) {
  final rankA = _groupRank(a);
  final rankDifference = rankA - _groupRank(b);
  if (rankDifference != 0) {
    return rankDifference;
  }
  return rankA == 1 ? b.compareTo(a) : a.compareTo(b);
}

int compareMainAlbums(MainAlbum a, MainAlbum b) {
  final byTopFolder = compareTopFolders(a.topFolder, b.topFolder);
  return byTopFolder != 0 ? byTopFolder : a.folderPath.compareTo(b.folderPath);
}

List<MainAlbum> sortMainAlbums(Iterable<MainAlbum> albums) => albums.sorted(compareMainAlbums);

List<MainAlbumGroup> groupMainAlbums(Iterable<MainAlbum> albums) {
  final sorted = sortMainAlbums(albums.where((album) => !album.isMeeting));
  final groups = groupBy(sorted, (MainAlbum album) => album.topFolder);
  final topFolders = groups.keys.sorted(compareTopFolders);
  return [
    for (final topFolder in topFolders)
      MainAlbumGroup(
        topFolder: topFolder,
        entries: [for (final album in groups[topFolder]!) MainAlbumGroupEntry(album: album, label: album.groupLabel)],
      ),
  ];
}

List<MainAlbum> seriesMeetings(MainAlbum series, Iterable<MainAlbum> albums) =>
    albums.where((album) => album.seriesPath == series.folderPath).toList();

int _compareEventEntries(EventEntry a, EventEntry b) {
  final byDate = b.date.compareTo(a.date);
  return byDate != 0 ? byDate : a.album.name.compareTo(b.album.name);
}

List<EventYearGroup> groupEvents(Iterable<MainAlbum> albums) {
  final meetingsBySeries = groupBy(albums.where((album) => album.isMeeting), (MainAlbum album) => album.seriesPath);

  final events = albums
      .where((album) => album.isEvent && !album.isMeeting)
      .map((album) => EventEntry(album: album, date: album.eventDate));

  final series = albums.expand((album) {
    final meetings = meetingsBySeries[album.folderPath];
    if (meetings == null) {
      return const <EventEntry>[];
    }
    final latestDate = meetings.map((meeting) => meeting.eventDate).max;
    return [EventEntry(album: album, date: latestDate, meetingCount: meetings.length)];
  });

  final entries = [...events, ...series]..sort(_compareEventEntries);
  final byYear = groupBy(entries, (EventEntry entry) => entry.date.length >= 4 ? entry.date.substring(0, 4) : '');
  final years = byYear.keys.sorted((a, b) => b.compareTo(a));
  return [for (final year in years) EventYearGroup(year: year, entries: byYear[year]!)];
}

List<MainAlbum> searchMainAlbums(Iterable<MainAlbum> albums, String query) {
  final normalizedQuery = query.trim().toLowerCase();
  return sortMainAlbums(albums).where((album) => album.pathLabel.toLowerCase().contains(normalizedQuery)).toList();
}
