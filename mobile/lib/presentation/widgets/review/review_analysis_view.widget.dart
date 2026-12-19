import 'package:flutter/material.dart';
import 'package:immich_mobile/domain/models/review.model.dart';
import 'package:immich_mobile/domain/utils/review.utils.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/extensions/theme_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/review/review_common.widget.dart';

const _maxAlbumRows = 6;
const _maxCalendarEvents = 5;

class ReviewAnalysisView extends StatefulWidget {
  final ReviewAnalysis analysis;
  final String? sortingPath;
  final ValueChanged<String> onSort;
  final ValueChanged<String> onRelated;
  final ValueChanged<String> onSeries;
  final VoidCallback onPrepare;
  final VoidCallback onReanalyze;

  const ReviewAnalysisView({
    super.key,
    required this.analysis,
    required this.sortingPath,
    required this.onSort,
    required this.onRelated,
    required this.onSeries,
    required this.onPrepare,
    required this.onReanalyze,
  });

  @override
  State<ReviewAnalysisView> createState() => _ReviewAnalysisViewState();
}

class _ReviewAnalysisViewState extends State<ReviewAnalysisView> {
  final _seriesController = TextEditingController();
  final _albumSearchController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _seriesController.addListener(_rebuild);
    _albumSearchController.addListener(_rebuild);
  }

  @override
  void dispose() {
    _seriesController.dispose();
    _albumSearchController.dispose();
    super.dispose();
  }

  void _rebuild() => setState(() {});

  bool get _isBusy => widget.sortingPath != null;

  List<ReviewAlbumMatch> get _albumRows {
    final analysis = widget.analysis;
    final terms = _albumSearchController.text.toLowerCase().split(RegExp(r'\s+')).where((term) => term.isNotEmpty);
    if (terms.isEmpty) {
      final suggested = analysis.suggestions.map((suggestion) => suggestion.folderPath).toSet();
      return analysis.albums.where((album) => !suggested.contains(album.target)).take(_maxAlbumRows).toList();
    }
    return analysis.albums
        .where((album) => terms.every((term) => album.folderPath.toLowerCase().contains(term)))
        .take(_maxAlbumRows)
        .toList();
  }

  void _openSeries() {
    final name = _seriesController.text.trim();
    if (name.isNotEmpty && !_isBusy) {
      widget.onSeries(name);
    }
  }

  @override
  Widget build(BuildContext context) {
    final analysis = widget.analysis;
    final recurring = analysis.recurring;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _ReviewStatusSection(analysis: analysis, onPrepare: widget.onPrepare, onReanalyze: widget.onReanalyze),
        ReviewSection(
          title: context.t.review_suggestions,
          children: [
            for (final suggestion in analysis.suggestions)
              _SuggestionCard(
                key: ValueKey(suggestion.folderPath),
                suggestion: suggestion,
                sortingPath: widget.sortingPath,
                onSort: widget.onSort,
                onRelated: widget.onRelated,
              ),
          ],
        ),
        ReviewSection(
          title: context.t.review_series,
          children: [
            Text(context.t.review_series_description, style: context.textTheme.bodySmall),
            const SizedBox(height: 8),
            if (recurring != null && _seriesController.text.trim() != toSeriesName(recurring.title))
              Align(
                alignment: Alignment.centerLeft,
                child: OutlinedButton.icon(
                  icon: const Icon(Icons.event_repeat_rounded, size: 18),
                  label: Text(context.t.review_series_recurring(title: recurring.title, count: recurring.count)),
                  onPressed: () => _seriesController.text = toSeriesName(recurring.title),
                ),
              ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _seriesController,
                    textInputAction: TextInputAction.search,
                    onSubmitted: (_) => _openSeries(),
                    decoration: InputDecoration(
                      prefixIcon: const Icon(Icons.event_repeat_rounded),
                      hintText: context.t.review_series_name_placeholder,
                      labelText: context.t.review_series_name,
                      isDense: true,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton.icon(
                  icon: const Icon(Icons.search_rounded),
                  label: Text(context.t.review_series_search),
                  onPressed: _seriesController.text.trim().isEmpty || _isBusy ? null : _openSeries,
                ),
              ],
            ),
          ],
        ),
        if (analysis.albums.isNotEmpty)
          ReviewSection(
            title: context.t.review_choose_album,
            children: [
              TextField(
                controller: _albumSearchController,
                decoration: InputDecoration(
                  prefixIcon: const Icon(Icons.search_rounded),
                  hintText: context.t.review_search_albums,
                  isDense: true,
                  border: const OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 8),
              ..._albumRows.map(
                (album) => _AlbumMatchCard(
                  key: ValueKey(album.id),
                  album: album,
                  sortingPath: widget.sortingPath,
                  onSort: widget.onSort,
                  onRelated: widget.onRelated,
                ),
              ),
              if (_albumRows.isEmpty) Text(context.t.review_no_matching_albums, style: context.textTheme.bodySmall),
            ],
          ),
        if (analysis.hasContext) _ReviewContextSection(analysis: analysis),
        if (analysis.captions.isNotEmpty)
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: Text(context.t.review_captions, style: context.textTheme.titleSmall),
            children: [
              for (final caption in analysis.captions)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.notes_rounded, size: 18),
                  title: Text(caption),
                ),
            ],
          ),
      ],
    );
  }
}

class _ReviewStatusSection extends StatelessWidget {
  final ReviewAnalysis analysis;
  final VoidCallback onPrepare;
  final VoidCallback onReanalyze;

  const _ReviewStatusSection({required this.analysis, required this.onPrepare, required this.onReanalyze});

  @override
  Widget build(BuildContext context) {
    final status = analysis.status;
    final mutedStyle = context.textTheme.bodySmall?.copyWith(color: context.colorScheme.onSurfaceSecondary);

    return Container(
      margin: const EdgeInsets.only(bottom: 20),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.colorScheme.surfaceContainerHigh,
        borderRadius: const BorderRadius.all(Radius.circular(12)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 12,
            runSpacing: 4,
            children: [
              Text(
                context.t.review_status_date(date: analysis.date, endDate: analysis.endDate),
                style: context.textTheme.bodySmall,
              ),
              Text(context.t.review_status_calendars(count: status.calendarCount), style: mutedStyle),
              if (status.smartSearchEnabled)
                Text(
                  context.t.review_status_scenes(done: status.withSmartSearch, total: status.total),
                  style: mutedStyle,
                ),
              if (status.facesEnabled)
                Text(
                  context.t.review_status_faces(done: status.withFaces, total: status.total),
                  style: mutedStyle,
                ),
              if (status.captionEnabled)
                Text(
                  context.t.review_status_captions(done: status.withCaption, total: status.total),
                  style: mutedStyle,
                ),
              Text(context.t.review_status_duration(duration: status.durationMs), style: mutedStyle),
            ],
          ),
          if (status.missing > 0) ...[
            const SizedBox(height: 8),
            Text(
              context.t.review_status_incomplete(count: status.missing),
              style: context.textTheme.bodySmall?.copyWith(color: context.colorScheme.error),
            ),
            Wrap(
              spacing: 8,
              children: [
                OutlinedButton(onPressed: onPrepare, child: Text(context.t.review_prepare)),
                TextButton.icon(
                  icon: const Icon(Icons.refresh_rounded, size: 18),
                  label: Text(context.t.review_analyze_again),
                  onPressed: onReanalyze,
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _SuggestionCard extends StatefulWidget {
  final ReviewSuggestion suggestion;
  final String? sortingPath;
  final ValueChanged<String> onSort;
  final ValueChanged<String> onRelated;

  const _SuggestionCard({
    super.key,
    required this.suggestion,
    required this.sortingPath,
    required this.onSort,
    required this.onRelated,
  });

  @override
  State<_SuggestionCard> createState() => _SuggestionCardState();
}

class _SuggestionCardState extends State<_SuggestionCard> {
  TextEditingController? _parentController;
  TextEditingController? _nameController;

  bool get _isEditing => _parentController != null;

  String get _editedPath => joinFolderPath(_parentController?.text ?? '', _nameController?.text ?? '');

  bool get _canSubmitEdit => (_nameController?.text.trim().isNotEmpty ?? false) && widget.sortingPath == null;

  @override
  void dispose() {
    _disposeControllers();
    super.dispose();
  }

  void _disposeControllers() {
    _parentController?.dispose();
    _nameController?.dispose();
    _parentController = null;
    _nameController = null;
  }

  void _startEditing() {
    final (:parent, :name) = splitFolderPath(widget.suggestion.folderPath);
    setState(() {
      _parentController = TextEditingController(text: parent)..addListener(_rebuild);
      _nameController = TextEditingController(text: name)..addListener(_rebuild);
    });
  }

  void _stopEditing() => setState(_disposeControllers);

  void _rebuild() => setState(() {});

  @override
  Widget build(BuildContext context) {
    final suggestion = widget.suggestion;
    final isBusy = widget.sortingPath != null;

    if (_isEditing) {
      return ReviewCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: _parentController,
              decoration: InputDecoration(labelText: context.t.review_folder, isDense: true),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _nameController,
              autofocus: true,
              decoration: InputDecoration(labelText: context.t.name, isDense: true),
              onSubmitted: (_) => _canSubmitEdit ? widget.onSort(_editedPath) : null,
            ),
            const SizedBox(height: 6),
            Text(_editedPath, style: context.textTheme.labelSmall?.copyWith(fontFamily: 'monospace')),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                IconButton(tooltip: context.t.cancel, icon: const Icon(Icons.close_rounded), onPressed: _stopEditing),
                IconButton(
                  tooltip: context.t.review_related_add,
                  icon: const Icon(Icons.add_photo_alternate_outlined),
                  onPressed: _canSubmitEdit ? () => widget.onRelated(_editedPath) : null,
                ),
                _SortButton(
                  isLoading: widget.sortingPath == _editedPath,
                  onPressed: _canSubmitEdit ? () => widget.onSort(_editedPath) : null,
                ),
              ],
            ),
          ],
        ),
      );
    }

    return ReviewCard(
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  suggestion.albumName,
                  overflow: TextOverflow.ellipsis,
                  style: context.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600),
                ),
                Text(
                  suggestion.folderPath,
                  overflow: TextOverflow.ellipsis,
                  style: context.textTheme.labelSmall?.copyWith(
                    fontFamily: 'monospace',
                    color: context.colorScheme.onSurfaceSecondary,
                  ),
                ),
                const SizedBox(height: 4),
                Wrap(
                  spacing: 4,
                  runSpacing: 4,
                  children: [
                    for (final reason in suggestion.reasons)
                      ReviewChip(icon: reviewReasonIcon(reason.type), label: analysisReasonLabel(context, reason)),
                  ],
                ),
              ],
            ),
          ),
          Column(
            children: [
              _SortButton(
                isLoading: widget.sortingPath == suggestion.folderPath,
                onPressed: isBusy ? null : () => widget.onSort(suggestion.folderPath),
              ),
              IconButton(
                tooltip: context.t.review_related_add,
                icon: const Icon(Icons.add_photo_alternate_outlined),
                onPressed: isBusy ? null : () => widget.onRelated(suggestion.folderPath),
              ),
              IconButton(
                tooltip: context.t.edit,
                icon: const Icon(Icons.edit_outlined),
                onPressed: isBusy ? null : _startEditing,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _AlbumMatchCard extends StatelessWidget {
  final ReviewAlbumMatch album;
  final String? sortingPath;
  final ValueChanged<String> onSort;
  final ValueChanged<String> onRelated;

  const _AlbumMatchCard({
    super.key,
    required this.album,
    required this.sortingPath,
    required this.onSort,
    required this.onRelated,
  });

  String _formatDates() {
    final startDate = album.startDate;
    if (startDate == null) {
      return '';
    }
    final endDate = album.endDate;
    return endDate == null || endDate == startDate ? startDate : '$startDate – $endDate';
  }

  @override
  Widget build(BuildContext context) {
    final isBusy = sortingPath != null;
    final subtitle = [
      album.target,
      context.t.review_photo_count(count: album.assetCount),
      _formatDates(),
    ].where((part) => part.isNotEmpty).join(' · ');

    return ReviewCard(
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  album.albumName,
                  overflow: TextOverflow.ellipsis,
                  style: context.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600),
                ),
                Text(
                  subtitle,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.textTheme.labelSmall?.copyWith(color: context.colorScheme.onSurfaceSecondary),
                ),
              ],
            ),
          ),
          if (album.score > 0)
            ReviewChip(
              label: context.t.review_album_match(percent: (album.score * 100).round()),
              isHighlighted: album.score >= reviewStrongAlbumScore,
            ),
          _SortButton(isLoading: sortingPath == album.target, onPressed: isBusy ? null : () => onSort(album.target)),
          IconButton(
            tooltip: context.t.review_related_add,
            icon: const Icon(Icons.add_photo_alternate_outlined),
            onPressed: isBusy ? null : () => onRelated(album.target),
          ),
        ],
      ),
    );
  }
}

class _ReviewContextSection extends StatelessWidget {
  final ReviewAnalysis analysis;

  const _ReviewContextSection({required this.analysis});

  @override
  Widget build(BuildContext context) {
    final mutedStyle = context.textTheme.bodySmall?.copyWith(color: context.colorScheme.onSurfaceSecondary);

    Widget signals(String title, List<String> labels) => ReviewSection(
      title: title,
      children: [
        Wrap(spacing: 4, runSpacing: 4, children: [for (final label in labels) ReviewChip(label: label)]),
      ],
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (analysis.calendarEvents.isNotEmpty)
          ReviewSection(
            title: context.t.review_calendar_events,
            children: [
              for (final event in analysis.calendarEvents.take(_maxCalendarEvents))
                Text.rich(
                  TextSpan(
                    text: event.title,
                    children: [
                      TextSpan(
                        text: ' · ${event.calendarName} · ${context.t.review_photo_count(count: event.count)}',
                        style: mutedStyle,
                      ),
                    ],
                  ),
                  style: context.textTheme.bodySmall,
                ),
            ],
          ),
        if (analysis.people.isNotEmpty)
          signals(context.t.people, [for (final person in analysis.people) '${person.label} · ${person.count}']),
        if (analysis.places.isNotEmpty)
          signals(context.t.places, [for (final place in analysis.places) '${place.label} · ${place.count}']),
        if (analysis.scenes.isNotEmpty)
          signals(context.t.review_scenes, [for (final scene in analysis.scenes) '${scene.label} · ${scene.count}%']),
      ],
    );
  }
}

class _SortButton extends StatelessWidget {
  final bool isLoading;
  final VoidCallback? onPressed;

  const _SortButton({required this.isLoading, required this.onPressed});

  @override
  Widget build(BuildContext context) {
    if (isLoading) {
      return const Padding(
        padding: EdgeInsets.all(12),
        child: SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2)),
      );
    }

    return IconButton.filled(
      tooltip: context.t.review_accept,
      icon: const Icon(Icons.check_rounded),
      onPressed: onPressed,
    );
  }
}

String analysisReasonLabel(BuildContext context, ReviewReason reason) => switch (reason.type) {
  ReviewReasonType.existing => context.t.review_existing_folder,
  ReviewReasonType.similar => context.t.review_similar(percent: reason.label),
  ReviewReasonType.schedule => context.t.review_same_weekday(
    weekday: reviewWeekdayName(int.tryParse(reason.label) ?? 0).ifEmpty(reason.label),
  ),
  _ => reason.label,
};

extension on String {
  String ifEmpty(String fallback) => isEmpty ? fallback : this;
}
