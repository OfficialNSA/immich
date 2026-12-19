import 'dart:math' as math;

enum ReviewReasonType { existing, calendar, people, place, scene, caption, date, similar, schedule, time }

class ReviewReason {
  final ReviewReasonType type;
  final String label;

  const ReviewReason({required this.type, required this.label});
}

class ReviewSuggestion {
  final String? albumId;
  final String albumName;
  final String folderPath;
  final List<ReviewReason> reasons;

  const ReviewSuggestion({required this.albumName, required this.folderPath, required this.reasons, this.albumId});
}

class ReviewAlbumMatch {
  final String id;
  final String albumName;
  final int assetCount;
  final String? startDate;
  final String? endDate;
  final String folderPath;
  final String? targetFolderPath;
  final double score;
  final List<ReviewReason> reasons;

  const ReviewAlbumMatch({
    required this.id,
    required this.albumName,
    required this.assetCount,
    required this.folderPath,
    required this.score,
    required this.reasons,
    this.startDate,
    this.endDate,
    this.targetFolderPath,
  });

  String get target => targetFolderPath ?? folderPath;
}

class ReviewCalendarMatch {
  final String title;
  final String calendarName;
  final int count;

  const ReviewCalendarMatch({required this.title, required this.calendarName, required this.count});
}

class ReviewSignal {
  final String label;
  final int count;

  const ReviewSignal({required this.label, required this.count});
}

class ReviewRecurring {
  final String title;
  final int count;

  const ReviewRecurring({required this.title, required this.count});
}

class ReviewStatus {
  final int total;
  final int withPreview;
  final int withSmartSearch;
  final int withFaces;
  final int withCaption;
  final bool smartSearchEnabled;
  final bool facesEnabled;
  final bool captionEnabled;
  final int calendarCount;
  final int durationMs;

  const ReviewStatus({
    required this.total,
    required this.withPreview,
    required this.withSmartSearch,
    required this.withFaces,
    required this.withCaption,
    required this.smartSearchEnabled,
    required this.facesEnabled,
    required this.captionEnabled,
    required this.calendarCount,
    required this.durationMs,
  });

  int get missing => [
    total - withPreview,
    smartSearchEnabled ? total - withSmartSearch : 0,
    facesEnabled ? total - withFaces : 0,
    captionEnabled ? total - withCaption : 0,
  ].reduce(math.max);
}

class ReviewAnalysis {
  final List<ReviewAlbumMatch> albums;
  final List<ReviewCalendarMatch> calendarEvents;
  final List<String> captions;
  final String date;
  final String endDate;
  final List<ReviewSignal> people;
  final List<ReviewSignal> places;
  final List<ReviewSignal> scenes;
  final ReviewRecurring? recurring;
  final ReviewStatus status;
  final List<ReviewSuggestion> suggestions;

  const ReviewAnalysis({
    required this.albums,
    required this.calendarEvents,
    required this.captions,
    required this.date,
    required this.endDate,
    required this.people,
    required this.places,
    required this.scenes,
    required this.status,
    required this.suggestions,
    this.recurring,
  });

  bool get hasContext => calendarEvents.isNotEmpty || people.isNotEmpty || places.isNotEmpty || scenes.isNotEmpty;
}

class ReviewSortResult {
  final List<String> folderPaths;
  final List<String> sortedIds;
  final int failedCount;

  const ReviewSortResult({required this.folderPaths, required this.sortedIds, required this.failedCount});
}

class ReviewMeeting {
  final String date;
  final String name;
  final List<String> assetIds;
  final bool isCalendarMatch;
  final List<ReviewReason> reasons;

  const ReviewMeeting({
    required this.date,
    required this.name,
    required this.assetIds,
    required this.isCalendarMatch,
    required this.reasons,
  });
}

class ReviewSchedule {
  final int weekday;
  final String from;
  final String to;

  const ReviewSchedule({required this.weekday, required this.from, required this.to});
}

class ReviewSeries {
  final String seriesName;
  final List<String> calendarTitles;
  final ReviewSchedule? schedule;
  final List<ReviewMeeting> selection;
  final List<ReviewMeeting> candidates;

  const ReviewSeries({
    required this.seriesName,
    required this.calendarTitles,
    required this.selection,
    required this.candidates,
    this.schedule,
  });
}

class ReviewSeriesMeeting {
  final String date;
  final String name;
  final List<String> assetIds;

  const ReviewSeriesMeeting({required this.date, required this.name, required this.assetIds});
}

class ReviewRelatedCandidate {
  final String id;
  final DateTime localDateTime;
  final bool isSuggested;
  final List<ReviewReason> reasons;

  const ReviewRelatedCandidate({
    required this.id,
    required this.localDateTime,
    required this.isSuggested,
    required this.reasons,
  });
}

class ReviewRelated {
  final List<String> dates;
  final List<String> eventTitles;
  final List<ReviewRelatedCandidate> candidates;

  const ReviewRelated({required this.dates, required this.eventTitles, required this.candidates});
}

class ReviewSource {
  final String path;
  final String name;
  final String? libraryName;
  final int count;

  const ReviewSource({required this.path, required this.name, required this.count, this.libraryName});
}
