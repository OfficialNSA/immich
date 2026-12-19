import 'dart:async';

import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/domain/models/review.model.dart';
import 'package:immich_mobile/domain/utils/review.utils.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/extensions/datetime_extensions.dart';
import 'package:immich_mobile/extensions/theme_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/review/review_common.widget.dart';
import 'package:immich_mobile/utils/error_handler.dart';
import 'package:intl/intl.dart';

const _maxThumbnails = 16;
const _maxSelectionThumbnails = 12;
const _relatedReasonTypes = {
  ReviewReasonType.calendar,
  ReviewReasonType.time,
  ReviewReasonType.place,
  ReviewReasonType.people,
  ReviewReasonType.similar,
};

class ReviewRelatedView extends ConsumerStatefulWidget {
  final List<String> assetIds;
  final String folderPath;
  final ValueChanged<ReviewSortResult> onSorted;

  const ReviewRelatedView({super.key, required this.assetIds, required this.folderPath, required this.onSorted});

  @override
  ConsumerState<ReviewRelatedView> createState() => _ReviewRelatedViewState();
}

class _ReviewRelatedViewState extends ConsumerState<ReviewRelatedView> {
  ReviewRelated? _related;
  bool _isLoading = true;
  bool _isSorting = false;
  final Set<String> _selectedIds = {};
  final Set<String> _expandedDays = {};

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    setState(() => _isLoading = true);
    try {
      final related = await ref.read(Store.review).searchRelated(widget.assetIds, widget.folderPath);
      if (!mounted) {
        return;
      }
      setState(() {
        _related = related;
        _selectedIds
          ..clear()
          ..addAll(related.candidates.where((candidate) => candidate.isSuggested).map((candidate) => candidate.id));
      });
    } catch (error, stack) {
      handleError(error, stack: stack, description: 'Failed to search related assets');
    } finally {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  void _toggle(String id) => setState(() => _selectedIds.contains(id) ? _selectedIds.remove(id) : _selectedIds.add(id));

  void _setAll(Iterable<ReviewRelatedCandidate> candidates, bool isSelected) {
    setState(() {
      final ids = candidates.map((candidate) => candidate.id);
      isSelected ? _selectedIds.addAll(ids) : _selectedIds.removeAll(ids);
    });
  }

  Future<void> _sort() async {
    setState(() => _isSorting = true);
    try {
      final result = await ref.read(Store.review).sort([...widget.assetIds, ..._selectedIds], widget.folderPath);
      widget.onSorted(result);
    } catch (error, stack) {
      handleError(error, stack: stack, description: 'Failed to sort related assets');
    } finally {
      if (mounted) {
        setState(() => _isSorting = false);
      }
    }
  }

  String _reasonLabel(BuildContext context, ReviewReason reason) {
    switch (reason.type) {
      case ReviewReasonType.time:
        final minutes = int.tryParse(reason.label) ?? 0;
        return minutes <= reviewNearMinutes
            ? context.t.review_related_time(minutes: minutes)
            : context.t.review_related_span;
      case ReviewReasonType.place:
        return reason.label.isEmpty ? context.t.review_related_place : reason.label;
      case ReviewReasonType.similar:
        return context.t.review_similar(percent: reason.label);
      default:
        return reason.label;
    }
  }

  String _describe(BuildContext context, ReviewRelatedCandidate candidate) => [
    DateFormat.Hm(resolvedDateTimeLocale()).format(candidate.localDateTime),
    ...candidate.reasons.map((reason) => _reasonLabel(context, reason)),
  ].join(' · ');

  @override
  Widget build(BuildContext context) {
    final related = _related;
    if (_isLoading) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: 12),
            Text(context.t.review_related_searching),
          ],
        ),
      );
    }

    if (related == null) {
      return Center(
        child: FilledButton.icon(
          icon: const Icon(Icons.refresh_rounded),
          label: Text(context.t.review_analyze_again),
          onPressed: _load,
        ),
      );
    }

    final days = groupRelatedByDay(related.candidates);
    final candidatesById = {for (final candidate in related.candidates) candidate.id: candidate};
    final mutedStyle = context.textTheme.labelSmall?.copyWith(color: context.colorScheme.onSurfaceSecondary);

    return Column(
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text(
                context.t.review_related_title,
                style: context.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600),
              ),
              Text(widget.folderPath, style: mutedStyle?.copyWith(fontFamily: 'monospace')),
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
                    for (final date in related.dates)
                      ReviewChip(icon: Icons.schedule_rounded, label: formatReviewDate(date, withYear: true)),
                    for (final title in related.eventTitles)
                      ReviewChip(icon: Icons.calendar_month_outlined, label: title),
                    ReviewChip(icon: Icons.place_outlined, label: context.t.review_related_place),
                    ReviewChip(icon: Icons.people_outline, label: context.t.people),
                    ReviewChip(icon: Icons.photo_library_outlined, label: context.t.review_related_similar),
                  ],
                ),
              ),
              ReviewSection(
                title:
                    '${context.t.review_series_selection} · ${context.t.review_photo_count(count: widget.assetIds.length)}',
                children: [
                  Wrap(
                    spacing: 4,
                    runSpacing: 4,
                    children: [
                      for (final assetId in widget.assetIds.take(_maxSelectionThumbnails))
                        ReviewThumbnail(
                          key: ValueKey(assetId),
                          assetId: assetId,
                          size: 56,
                          onOpen: () => showReviewAssetPreview(
                            context,
                            assetIds: widget.assetIds,
                            initialAssetId: assetId,
                            titleOf: (_) => context.t.review_series_selection,
                          ),
                        ),
                      if (widget.assetIds.length > _maxSelectionThumbnails)
                        ReviewMoreTile(size: 56, label: '+${widget.assetIds.length - _maxSelectionThumbnails}'),
                    ],
                  ),
                ],
              ),
              ReviewSection(
                title: context.t.review_related_candidates(count: related.candidates.length),
                trailing: related.candidates.isEmpty
                    ? null
                    : Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          TextButton(
                            onPressed: () => _setAll(related.candidates, true),
                            child: Text(context.t.select_all),
                          ),
                          TextButton(
                            onPressed: () => _setAll(related.candidates, false),
                            child: Text(context.t.unselect_all),
                          ),
                        ],
                      ),
                children: [
                  for (final (:date, :candidates) in days)
                    _dayCard(context, date, candidates, candidatesById, mutedStyle),
                  if (related.candidates.isEmpty)
                    Text(context.t.review_related_none, style: context.textTheme.bodySmall),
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
                label: Text(context.t.review_related_sort(count: widget.assetIds.length + _selectedIds.length)),
                onPressed: _isSorting ? null : _sort,
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _dayCard(
    BuildContext context,
    String date,
    List<ReviewRelatedCandidate> candidates,
    Map<String, ReviewRelatedCandidate> candidatesById,
    TextStyle? mutedStyle,
  ) {
    final isExpanded = _expandedDays.contains(date);
    final selectedCount = candidates.where((candidate) => _selectedIds.contains(candidate.id)).length;
    final shown = isExpanded ? candidates : candidates.take(_maxThumbnails).toList();
    final candidateIds = candidates.map((candidate) => candidate.id).toList();
    final dateLabel = formatReviewDate(date, withYear: true);

    String titleOf(String assetId) {
      final candidate = candidatesById[assetId];
      return candidate == null ? dateLabel : '$dateLabel · ${_describe(context, candidate)}';
    }

    return ReviewCard(
      key: ValueKey(date),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(dateLabel, style: context.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w600)),
              ),
              Text('$selectedCount / ${candidates.length}', style: mutedStyle),
              TextButton(
                onPressed: () => _setAll(candidates, selectedCount < candidates.length),
                child: Text(selectedCount < candidates.length ? context.t.select_all : context.t.unselect_all),
              ),
            ],
          ),
          Wrap(
            spacing: 4,
            runSpacing: 4,
            children: [
              for (final candidate in shown)
                Tooltip(
                  key: ValueKey(candidate.id),
                  message: _describe(context, candidate),
                  child: ReviewThumbnail(
                    assetId: candidate.id,
                    isSelected: _selectedIds.contains(candidate.id),
                    onToggle: () => _toggle(candidate.id),
                    onOpen: () => showReviewAssetPreview(
                      context,
                      assetIds: candidateIds,
                      initialAssetId: candidate.id,
                      titleOf: titleOf,
                      isSelected: _selectedIds.contains,
                      onToggle: _toggle,
                    ),
                    badges: [
                      for (final reason in candidate.reasons)
                        if (_relatedReasonTypes.contains(reason.type)) reviewReasonIcon(reason.type),
                    ],
                  ),
                ),
              if (candidates.length > _maxThumbnails)
                ReviewMoreTile(
                  label: isExpanded ? context.t.show_less : '+${candidates.length - _maxThumbnails}',
                  onTap: () => setState(() => isExpanded ? _expandedDays.remove(date) : _expandedDays.add(date)),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
