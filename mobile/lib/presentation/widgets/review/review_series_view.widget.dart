import 'dart:async';

import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/domain/models/review.model.dart';
import 'package:immich_mobile/domain/utils/review.utils.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/extensions/theme_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/review/review_common.widget.dart';
import 'package:immich_mobile/utils/error_handler.dart';

const _maxThumbnails = 8;

class ReviewSeriesView extends ConsumerStatefulWidget {
  final List<String> assetIds;
  final String seriesName;
  final ValueChanged<ReviewSortResult> onSorted;

  const ReviewSeriesView({super.key, required this.assetIds, required this.seriesName, required this.onSorted});

  @override
  ConsumerState<ReviewSeriesView> createState() => _ReviewSeriesViewState();
}

class _ReviewSeriesViewState extends ConsumerState<ReviewSeriesView> {
  ReviewSeries? _series;
  bool _isLoading = true;
  bool _isSorting = false;
  final Map<String, TextEditingController> _names = {};
  final Set<String> _checkedDates = {};
  final Set<String> _excludedIds = {};
  final Set<String> _expandedRows = {};

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void dispose() {
    for (final controller in _names.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _isLoading = true);
    try {
      final series = await ref.read(Store.review).searchSeries(widget.assetIds, widget.seriesName);
      if (!mounted) {
        return;
      }
      for (final controller in _names.values) {
        controller.dispose();
      }
      _names
        ..clear()
        ..addEntries(
          [
            ...series.selection,
            ...series.candidates,
          ].map((meeting) => MapEntry(meeting.date, TextEditingController(text: meeting.name)..addListener(_rebuild))),
        );
      setState(() {
        _series = series;
        _checkedDates
          ..clear()
          ..addAll(series.candidates.where((meeting) => meeting.isCalendarMatch).map((meeting) => meeting.date));
        _excludedIds.clear();
      });
    } catch (error, stack) {
      handleError(error, stack: stack, description: 'Failed to search review series');
    } finally {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  void _rebuild() => setState(() {});

  String get _seriesName => _series?.seriesName ?? widget.seriesName;

  String _nameOf(String date) => _names[date]?.text ?? '';

  List<String> _includedIds(ReviewMeeting meeting) =>
      meeting.assetIds.where((id) => !_excludedIds.contains(id)).toList();

  bool _isPhotoSelected(String id, String date, {required bool isCandidate}) =>
      !_excludedIds.contains(id) && (!isCandidate || _checkedDates.contains(date));

  void _toggleAsset(String id, ReviewMeeting meeting, {required bool isCandidate}) {
    setState(() {
      if (_isPhotoSelected(id, meeting.date, isCandidate: isCandidate)) {
        _excludedIds.add(id);
        return;
      }
      if (isCandidate && !_checkedDates.contains(meeting.date)) {
        _excludedIds.addAll(meeting.assetIds);
        _checkedDates.add(meeting.date);
      }
      _excludedIds.remove(id);
    });
  }

  void _toggleMeeting(String date, bool isChecked) {
    setState(() => isChecked ? _checkedDates.add(date) : _checkedDates.remove(date));
  }

  void _setAll(bool isChecked) {
    setState(() {
      _checkedDates.clear();
      if (isChecked) {
        _checkedDates.addAll(_series?.candidates.map((meeting) => meeting.date) ?? const []);
      }
    });
  }

  List<ReviewSeriesMeeting> get _meetings {
    final series = _series;
    if (series == null) {
      return const [];
    }
    return [...series.selection, ...series.candidates.where((meeting) => _checkedDates.contains(meeting.date))]
        .map(
          (meeting) =>
              ReviewSeriesMeeting(date: meeting.date, name: _nameOf(meeting.date), assetIds: _includedIds(meeting)),
        )
        .where((meeting) => meeting.assetIds.isNotEmpty)
        .toList();
  }

  Future<void> _sort() async {
    final meetings = _meetings;
    if (meetings.isEmpty) {
      return;
    }

    setState(() => _isSorting = true);
    try {
      final result = await ref.read(Store.review).sortSeries(_seriesName, meetings);
      widget.onSorted(result);
    } catch (error, stack) {
      handleError(error, stack: stack, description: 'Failed to sort review series');
    } finally {
      if (mounted) {
        setState(() => _isSorting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final series = _series;
    if (_isLoading) {
      return _ReviewLoading(message: context.t.review_series_searching);
    }

    if (series == null) {
      return Center(
        child: FilledButton.icon(
          icon: const Icon(Icons.refresh_rounded),
          label: Text(context.t.review_analyze_again),
          onPressed: _load,
        ),
      );
    }

    final meetings = _meetings;
    final photoCount = meetings.fold<int>(0, (total, meeting) => total + meeting.assetIds.length);
    final meetingCount = meetings.map((meeting) => meeting.date).toSet().length;
    final schedule = series.schedule;

    return Column(
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text(
                context.t.review_series_title(name: _seriesName),
                style: context.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                margin: const EdgeInsets.only(bottom: 20),
                decoration: BoxDecoration(
                  color: context.colorScheme.surfaceContainerHigh,
                  borderRadius: const BorderRadius.all(Radius.circular(12)),
                ),
                child: Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(context.t.review_series_search_by, style: context.textTheme.bodySmall),
                    for (final title in series.calendarTitles)
                      ReviewChip(icon: Icons.calendar_month_outlined, label: title),
                    if (series.calendarTitles.isEmpty)
                      Text(context.t.review_series_no_calendar, style: context.textTheme.bodySmall),
                    if (schedule != null)
                      ReviewChip(
                        icon: Icons.schedule_rounded,
                        label: '${reviewWeekdayName(schedule.weekday)} ${schedule.from}–${schedule.to}',
                      ),
                  ],
                ),
              ),
              ReviewSection(
                title: context.t.review_series_selection,
                children: [for (final meeting in series.selection) _meetingRow(context, meeting, isCandidate: false)],
              ),
              ReviewSection(
                title: context.t.review_series_candidates(count: series.candidates.length),
                trailing: series.candidates.isEmpty
                    ? null
                    : Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          TextButton(onPressed: () => _setAll(true), child: Text(context.t.select_all)),
                          TextButton(onPressed: () => _setAll(false), child: Text(context.t.unselect_all)),
                        ],
                      ),
                children: [
                  for (final meeting in series.candidates) _meetingRow(context, meeting, isCandidate: true),
                  if (series.candidates.isEmpty)
                    Text(context.t.review_series_no_candidates, style: context.textTheme.bodySmall),
                ],
              ),
            ],
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                icon: _isSorting
                    ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.check_rounded),
                label: Text(context.t.review_series_create(count: meetingCount, photos: photoCount)),
                onPressed: meetings.isEmpty || _isSorting ? null : _sort,
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _meetingRow(BuildContext context, ReviewMeeting meeting, {required bool isCandidate}) {
    final isChecked = !isCandidate || _checkedDates.contains(meeting.date);
    final rowKey = '$isCandidate-${meeting.date}';
    final isExpanded = _expandedRows.contains(rowKey);
    final shownIds = isExpanded ? meeting.assetIds : meeting.assetIds.take(_maxThumbnails).toList();
    final year = meeting.date.length >= 4 ? meeting.date.substring(0, 4) : meeting.date;
    final mutedStyle = context.textTheme.labelSmall?.copyWith(color: context.colorScheme.onSurfaceSecondary);

    String titleOf(String _) {
      final name = _nameOf(meeting.date).trim();
      return '${formatReviewDate(meeting.date)} $year${name.isEmpty ? '' : ' · $name'}';
    }

    return ReviewCard(
      key: ValueKey(rowKey),
      isDimmed: !isChecked,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              if (isCandidate)
                Checkbox(value: isChecked, onChanged: (value) => _toggleMeeting(meeting.date, value ?? false)),
              SizedBox(
                width: 84,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      formatReviewDate(meeting.date),
                      style: context.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w600),
                    ),
                    Text(year, style: mutedStyle),
                  ],
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    TextField(
                      controller: _names[meeting.date],
                      enabled: isChecked,
                      decoration: InputDecoration(hintText: context.t.review_meeting_name, isDense: true),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      seriesMeetingFolderPath(_seriesName, meeting.date, _nameOf(meeting.date)),
                      overflow: TextOverflow.ellipsis,
                      style: mutedStyle?.copyWith(fontFamily: 'monospace'),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Text(context.t.review_photo_count(count: _includedIds(meeting).length), style: mutedStyle),
            ],
          ),
          if (meeting.reasons.isNotEmpty) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 4,
              runSpacing: 4,
              children: [
                for (final reason in meeting.reasons)
                  reason.type == ReviewReasonType.schedule
                      ? ReviewChip(icon: Icons.schedule_rounded, label: _formatSchedule(reason.label))
                      : ReviewChip(icon: Icons.calendar_month_outlined, label: reason.label),
              ],
            ),
          ],
          const SizedBox(height: 8),
          Wrap(
            spacing: 4,
            runSpacing: 4,
            children: [
              for (final assetId in shownIds)
                ReviewThumbnail(
                  key: ValueKey(assetId),
                  assetId: assetId,
                  isSelected: _isPhotoSelected(assetId, meeting.date, isCandidate: isCandidate),
                  onToggle: () => _toggleAsset(assetId, meeting, isCandidate: isCandidate),
                  onOpen: () => showReviewAssetPreview(
                    context,
                    assetIds: meeting.assetIds,
                    initialAssetId: assetId,
                    titleOf: titleOf,
                    isSelected: (id) => _isPhotoSelected(id, meeting.date, isCandidate: isCandidate),
                    onToggle: (id) => _toggleAsset(id, meeting, isCandidate: isCandidate),
                  ),
                ),
              if (meeting.assetIds.length > _maxThumbnails)
                ReviewMoreTile(
                  label: isExpanded ? context.t.show_less : '+${meeting.assetIds.length - _maxThumbnails}',
                  onTap: () => setState(() => isExpanded ? _expandedRows.remove(rowKey) : _expandedRows.add(rowKey)),
                ),
            ],
          ),
        ],
      ),
    );
  }

  static String _formatSchedule(String label) {
    final parts = label.split(' ');
    final weekday = reviewWeekdayName(int.tryParse(parts.first) ?? 0);
    return [weekday, if (parts.length > 1) parts[1]].where((part) => part.isNotEmpty).join(' ');
  }
}

class _ReviewLoading extends StatelessWidget {
  final String message;

  const _ReviewLoading({required this.message});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [const CircularProgressIndicator(), const SizedBox(height: 12), Text(message)],
      ),
    );
  }
}
