import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/server/api_repository.dart';
import 'package:immich_mobile/domain/models/asset/base_asset.model.dart' hide AssetVisibility;
import 'package:immich_mobile/domain/models/review.model.dart';
import 'package:immich_mobile/domain/utils/review.utils.dart';
import 'package:immich_mobile/extensions/asset_extensions.dart';
import 'package:immich_mobile/providers/api.provider.dart';
import 'package:openapi/api.dart' hide ReviewReasonType;

final reviewApiRepositoryProvider = Provider((ref) {
  final apiService = ref.watch(apiServiceProvider);
  return ReviewApiRepository(apiService.reviewApi, apiService.timelineApi);
});

class ReviewApiRepository extends ApiRepository {
  static const _bucketBatchSize = 8;

  final ReviewApi _api;
  final TimelineApi _timelineApi;

  const ReviewApiRepository(this._api, this._timelineApi);

  Future<ReviewAnalysis> analyze(List<String> assetIds) async {
    final response = await checkNull(_api.analyzeAssets(ReviewAnalyzeDto(assetIds: assetIds)));
    return _toAnalysis(response);
  }

  Future<int> prepare(List<String> assetIds) async {
    final response = await checkNull(_api.prepareAssetsForReview(ReviewAnalyzeDto(assetIds: assetIds)));
    return response.queued;
  }

  Future<ReviewSortResult> sort(List<String> assetIds, String folderPath) async {
    final response = await checkNull(_api.sortAssets(ReviewSortDto(assetIds: assetIds, folderPath: folderPath)));
    return _toSortResult([response.folderPath], response.results);
  }

  Future<ReviewSeries> searchSeries(List<String> assetIds, String seriesName) async {
    final response = await checkNull(
      _api.searchReviewSeries(ReviewSeriesSearchDto(assetIds: assetIds, seriesName: seriesName)),
    );
    return ReviewSeries(
      seriesName: response.seriesName,
      calendarTitles: response.calendarTitles,
      schedule: response.schedule == null
          ? null
          : ReviewSchedule(
              weekday: response.schedule!.weekday,
              from: response.schedule!.from,
              to: response.schedule!.to,
            ),
      selection: response.selection.map(_toMeeting).toList(),
      candidates: response.candidates.map(_toMeeting).toList(),
    );
  }

  Future<ReviewSortResult> sortSeries(String seriesName, List<ReviewSeriesMeeting> meetings) async {
    final response = await checkNull(
      _api.sortReviewSeries(
        ReviewSeriesSortDto(
          seriesName: seriesName,
          meetings: meetings
              .map(
                (meeting) => ReviewSeriesMeetingDto(
                  date: DateTime.parse(meeting.date),
                  name: meeting.name,
                  assetIds: meeting.assetIds,
                ),
              )
              .toList(),
        ),
      ),
    );
    return _toSortResult(response.folderPaths, response.results);
  }

  Future<ReviewRelated> searchRelated(List<String> assetIds, String folderPath) async {
    final response = await checkNull(
      _api.searchReviewRelated(ReviewRelatedSearchDto(assetIds: assetIds, folderPath: Optional.present(folderPath))),
    );
    return ReviewRelated(
      dates: response.dates,
      eventTitles: response.eventTitles,
      candidates: response.candidates
          .map(
            (candidate) => ReviewRelatedCandidate(
              id: candidate.id,
              localDateTime: DateTime.parse(candidate.localDateTime),
              isSuggested: candidate.isSuggested,
              reasons: candidate.reasons.map(_toReason).toList(),
            ),
          )
          .toList(),
    );
  }

  Future<List<ReviewSource>> getSources() async {
    final response = await checkNull(_api.getReviewSources());
    return response
        .map(
          (source) =>
              ReviewSource(path: source.path, name: source.name, libraryName: source.libraryName, count: source.count),
        )
        .toList();
  }

  Future<List<String>> getFolders() => checkNull(_api.getReviewFolders());

  Future<List<BaseAsset>> getFolderAssets(String path) async {
    final response = await checkNull(_api.getReviewFolderAssets(path));
    return response.map((asset) => asset.toDtoWithExif()).toList();
  }

  Future<String?> getCaption(String assetId) async {
    final response = await _api.getAssetCaption(assetId);
    return response?.caption;
  }

  Future<Set<String>> getUnsortedAssetIds(List<String> folderPaths) async {
    final buckets = await checkNull(
      _timelineApi.getTimeBuckets(isSorted: false, folderPaths: folderPaths, visibility: AssetVisibility.timeline),
    );
    final ids = <String>{};
    for (var start = 0; start < buckets.length; start += _bucketBatchSize) {
      final batch = buckets.skip(start).take(_bucketBatchSize);
      final responses = await Future.wait(
        batch.map(
          (bucket) => checkNull(
            _timelineApi.getTimeBucket(
              bucket.timeBucket,
              isSorted: false,
              folderPaths: folderPaths,
              visibility: AssetVisibility.timeline,
            ),
          ),
        ),
      );
      for (final response in responses) {
        ids.addAll(response.id);
      }
    }
    return ids;
  }

  static ReviewSortResult _toSortResult(
    List<String> folderPaths,
    List<ReviewSeriesSortResponseDtoResultsInner> results,
  ) {
    final sortedIds = results.where((result) => result.success).map((result) => result.id).toList();
    return ReviewSortResult(
      folderPaths: folderPaths,
      sortedIds: sortedIds,
      failedCount: results.length - sortedIds.length,
    );
  }

  static ReviewReason _toReason(ReviewReasonDto dto) => ReviewReason(
    type: ReviewReasonType.values.asNameMap()[dto.type.toJson()] ?? ReviewReasonType.existing,
    label: dto.label,
  );

  static ReviewMeeting _toMeeting(ReviewMeetingDto dto) => ReviewMeeting(
    date: formatIsoDate(dto.date),
    name: dto.name,
    assetIds: dto.assetIds,
    isCalendarMatch: dto.isCalendarMatch,
    reasons: dto.reasons.map(_toReason).toList(),
  );

  static ReviewSignal _toSignal(ReviewSignalDto dto) => ReviewSignal(label: dto.label, count: dto.count);

  static ReviewAnalysis _toAnalysis(ReviewAnalysisResponseDto dto) => ReviewAnalysis(
    albums: dto.albums
        .map(
          (album) => ReviewAlbumMatch(
            id: album.id,
            albumName: album.albumName,
            assetCount: album.assetCount,
            startDate: album.startDate,
            endDate: album.endDate,
            folderPath: album.folderPath,
            targetFolderPath: album.targetFolderPath,
            score: album.score,
            reasons: album.reasons.map(_toReason).toList(),
          ),
        )
        .toList(),
    calendarEvents: dto.calendarEvents
        .map((event) => ReviewCalendarMatch(title: event.title, calendarName: event.calendarName, count: event.count))
        .toList(),
    captions: dto.captions,
    date: dto.date,
    endDate: dto.endDate,
    people: dto.people.map(_toSignal).toList(),
    places: dto.places.map(_toSignal).toList(),
    scenes: dto.scenes.map(_toSignal).toList(),
    recurring: dto.recurring == null ? null : ReviewRecurring(title: dto.recurring!.title, count: dto.recurring!.count),
    status: ReviewStatus(
      total: dto.status.total,
      withPreview: dto.status.withPreview,
      withSmartSearch: dto.status.withSmartSearch,
      withFaces: dto.status.withFaces,
      withCaption: dto.status.withCaption,
      smartSearchEnabled: dto.status.smartSearchEnabled,
      facesEnabled: dto.status.facesEnabled,
      captionEnabled: dto.status.captionEnabled,
      calendarCount: dto.status.calendarCount,
      durationMs: dto.status.durationMs,
    ),
    suggestions: dto.suggestions
        .map(
          (suggestion) => ReviewSuggestion(
            albumId: suggestion.albumId,
            albumName: suggestion.albumName,
            folderPath: suggestion.folderPath,
            reasons: suggestion.reasons.map(_toReason).toList(),
          ),
        )
        .toList(),
  );
}
