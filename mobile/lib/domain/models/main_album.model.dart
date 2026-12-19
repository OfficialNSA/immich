final _eventFolderPattern = RegExp(r'^(\d{4})/\1-\d{2}-\d{2}(?: [^/]+)?$');
final _meetingFolderPattern = RegExp(r'^(\d{4})/(?!\d{4}-\d{2}-\d{2})[^/]+/\1-\d{2}-\d{2}(?: [^/]+)?$');

const mainAlbumRootFolder = '.';

class MainAlbum {
  final String id;
  final String name;
  final String folderPath;
  final int assetCount;
  final String? thumbnailAssetId;
  final DateTime? startDate;
  final DateTime? endDate;

  const MainAlbum({
    required this.id,
    required this.name,
    required this.folderPath,
    required this.assetCount,
    this.thumbnailAssetId,
    this.startDate,
    this.endDate,
  });

  bool get isMeeting => _meetingFolderPattern.hasMatch(folderPath);

  bool get isEvent => isMeeting || _eventFolderPattern.hasMatch(folderPath);

  bool get isRenamable => folderPath.contains('/');

  String? get seriesPath => isMeeting ? folderPath.substring(0, folderPath.lastIndexOf('/')) : null;

  String get eventDate {
    if (!isEvent) {
      return '';
    }
    final lastSegment = folderPath.split('/').last;
    return lastSegment.length < 10 ? lastSegment : lastSegment.substring(0, 10);
  }

  String get topFolder => folderPath.split('/').first;

  String get pathLabel => folderPath == mainAlbumRootFolder ? name : folderPath.replaceAll('/', ' / ');

  String get groupLabel {
    final segments = folderPath.split('/');
    return segments.length > 2 ? segments.skip(1).join(' / ') : name;
  }

  @override
  bool operator ==(Object other) =>
      other is MainAlbum &&
      other.id == id &&
      other.name == name &&
      other.folderPath == folderPath &&
      other.assetCount == assetCount &&
      other.thumbnailAssetId == thumbnailAssetId &&
      other.startDate == startDate &&
      other.endDate == endDate;

  @override
  int get hashCode => Object.hash(id, name, folderPath, assetCount, thumbnailAssetId, startDate, endDate);
}

class MainAlbumGroupEntry {
  final MainAlbum album;
  final String label;

  const MainAlbumGroupEntry({required this.album, required this.label});
}

class MainAlbumGroup {
  final String topFolder;
  final List<MainAlbumGroupEntry> entries;

  const MainAlbumGroup({required this.topFolder, required this.entries});

  bool get isLibraryRoot => topFolder == mainAlbumRootFolder;
}

class EventEntry {
  final MainAlbum album;
  final String date;
  final int? meetingCount;

  const EventEntry({required this.album, required this.date, this.meetingCount});

  bool get isSeries => meetingCount != null;
}

class EventYearGroup {
  final String year;
  final List<EventEntry> entries;

  const EventYearGroup({required this.year, required this.entries});
}
