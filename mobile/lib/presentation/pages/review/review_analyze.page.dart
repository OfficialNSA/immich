import 'dart:async';

import 'package:auto_route/auto_route.dart';
import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/domain/models/review.model.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/review/review_analysis_view.widget.dart';
import 'package:immich_mobile/presentation/widgets/review/review_related_view.widget.dart';
import 'package:immich_mobile/presentation/widgets/review/review_series_view.widget.dart';
import 'package:immich_mobile/providers/background_sync.provider.dart';
import 'package:immich_mobile/providers/infrastructure/toast.provider.dart';
import 'package:immich_mobile/utils/error_handler.dart';

sealed class _ReviewAnalyzeMode {
  const _ReviewAnalyzeMode();
}

class _AnalysisMode extends _ReviewAnalyzeMode {
  const _AnalysisMode();
}

class _SeriesMode extends _ReviewAnalyzeMode {
  final String seriesName;

  const _SeriesMode(this.seriesName);
}

class _RelatedMode extends _ReviewAnalyzeMode {
  final String folderPath;

  const _RelatedMode(this.folderPath);
}

@RoutePage()
class ReviewAnalyzePage extends ConsumerStatefulWidget {
  final List<String> assetIds;

  const ReviewAnalyzePage({super.key, required this.assetIds});

  @override
  ConsumerState<ReviewAnalyzePage> createState() => _ReviewAnalyzePageState();
}

class _ReviewAnalyzePageState extends ConsumerState<ReviewAnalyzePage> {
  _ReviewAnalyzeMode _mode = const _AnalysisMode();
  AsyncValue<ReviewAnalysis> _analysis = const AsyncLoading();
  String? _sortingPath;

  @override
  void initState() {
    super.initState();
    unawaited(_analyze());
  }

  Future<void> _analyze() async {
    setState(() => _analysis = const AsyncLoading());
    final analysis = await AsyncValue.guard(() => ref.read(Store.review).analyze(widget.assetIds));
    if (mounted) {
      setState(() => _analysis = analysis);
    }
  }

  Future<void> _prepare() async {
    final toastService = ref.read(toastServiceProvider);
    final queuedMessage = context.t.review_analysis_queued;
    final errorMessage = context.t.errors.unable_to_queue_analysis;
    try {
      await ref.read(Store.review).prepare(widget.assetIds);
      toastService.success(queuedMessage);
    } catch (error, stack) {
      handleError(error, stack: stack, description: errorMessage);
    }
  }

  Future<void> _sort(String folderPath) async {
    setState(() => _sortingPath = folderPath);
    try {
      final result = await ref.read(Store.review).sort(widget.assetIds, folderPath);
      if (!mounted) {
        return;
      }
      await _completeSort(folderPath, result);
    } catch (error, stack) {
      handleError(error, stack: stack, description: 'Failed to sort assets');
    } finally {
      if (mounted) {
        setState(() => _sortingPath = null);
      }
    }
  }

  Future<void> _completeSeries(String seriesName, ReviewSortResult result) => _complete(
    result,
    context.t.review_series_sorted(
      count: result.sortedIds.length,
      meetings: result.folderPaths.length,
      name: seriesName,
    ),
  );

  Future<void> _completeSort(String folderPath, ReviewSortResult result) => _complete(
    result,
    context.t.review_sorted_count(count: result.sortedIds.length, folder: result.folderPaths.firstOrNull ?? folderPath),
  );

  Future<void> _complete(ReviewSortResult result, String message) async {
    final toastService = ref.read(toastServiceProvider);
    final backgroundSync = ref.read(backgroundSyncProvider);
    final failedMessage = context.t.review_sort_failed_count(count: result.failedCount);
    await toastService.success(message);
    if (result.failedCount > 0) {
      await toastService.error(failedMessage);
    }
    unawaited(backgroundSync.syncRemote(enqueue: true));
    if (mounted) {
      await context.maybePop(true);
    }
  }

  void _backToAnalysis() => setState(() => _mode = const _AnalysisMode());

  @override
  Widget build(BuildContext context) {
    final isSubView = _mode is! _AnalysisMode;

    return PopScope(
      canPop: !isSubView && _sortingPath == null,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && isSubView) {
          _backToAnalysis();
        }
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text(context.t.review_analyze_title(count: widget.assetIds.length)),
          leading: isSubView ? BackButton(onPressed: _backToAnalysis) : null,
        ),
        body: switch (_mode) {
          _SeriesMode(:final seriesName) => ReviewSeriesView(
            assetIds: widget.assetIds,
            seriesName: seriesName,
            onSorted: (result) => _completeSeries(seriesName, result),
          ),
          _RelatedMode(:final folderPath) => ReviewRelatedView(
            assetIds: widget.assetIds,
            folderPath: folderPath,
            onSorted: (result) => _completeSort(folderPath, result),
          ),
          _AnalysisMode() => _analysis.when(
            data: (analysis) => ReviewAnalysisView(
              analysis: analysis,
              sortingPath: _sortingPath,
              onSort: _sort,
              onRelated: (folderPath) => setState(() => _mode = _RelatedMode(folderPath)),
              onSeries: (seriesName) => setState(() => _mode = _SeriesMode(seriesName)),
              onPrepare: _prepare,
              onReanalyze: _analyze,
            ),
            error: (_, _) => Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(context.t.errors.unable_to_analyze_assets),
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    icon: const Icon(Icons.refresh_rounded),
                    label: Text(context.t.review_analyze_again),
                    onPressed: _analyze,
                  ),
                ],
              ),
            ),
            loading: () => Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const CircularProgressIndicator(),
                  const SizedBox(height: 12),
                  Text(context.t.review_analyzing(count: widget.assetIds.length)),
                ],
              ),
            ),
          ),
        },
      ),
    );
  }
}
