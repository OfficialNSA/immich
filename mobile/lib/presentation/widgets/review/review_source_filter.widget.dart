import 'dart:async';

import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/domain/models/review.model.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/providers/infrastructure/review.provider.dart';
import 'package:immich_mobile/providers/infrastructure/settings.provider.dart';

class ReviewSourceFilterButton extends ConsumerWidget {
  const ReviewSourceFilterButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final sources = ref.watch(reviewSourcesProvider);
    if (sources.length < 2) {
      return const SizedBox.shrink();
    }

    final includedPaths = ref.watch(reviewIncludedSourcePathsProvider);
    final label = includedPaths == null
        ? context.t.review_sources_all
        : context.t.review_sources_selected(count: includedPaths.length, total: sources.length);

    return IconButton(
      tooltip: label,
      isSelected: includedPaths != null,
      icon: const Icon(Icons.filter_list_rounded),
      selectedIcon: Icon(Icons.filter_list_rounded, color: context.primaryColor),
      onPressed: () => showModalBottomSheet<void>(
        context: context,
        showDragHandle: true,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (_) => const ReviewSourceFilterSheet(),
      ),
    );
  }
}

class ReviewSourceFilterSheet extends ConsumerWidget {
  const ReviewSourceFilterSheet({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final sources = ref.watch(reviewSourcesProvider);
    final excludedPaths = ref.watch(appConfigProvider.select((config) => config.review.excludedSources));
    final includedCount = sources.where((source) => !excludedPaths.contains(source.path)).length;
    final isAllIncluded = includedCount == sources.length;

    void write(List<String> excluded) {
      final known = excluded.where((path) => sources.any((source) => source.path == path)).toList();
      unawaited(ref.read(settingsProvider).write(.reviewExcludedSources, known));
    }

    void toggle(ReviewSource source, bool isIncluded) {
      write(isIncluded ? excludedPaths.where((path) => path != source.path).toList() : [...excludedPaths, source.path]);
    }

    return SafeArea(
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Text(
                isAllIncluded
                    ? context.t.review_sources_all
                    : context.t.review_sources_selected(count: includedCount, total: sources.length),
                style: context.textTheme.titleMedium,
              ),
            ),
            CheckboxListTile(
              value: isAllIncluded,
              title: Text(context.t.all),
              onChanged: isAllIncluded ? null : (_) => write(const []),
            ),
            const Divider(height: 1),
            for (final source in sources)
              Builder(
                builder: (context) {
                  final isIncluded = !excludedPaths.contains(source.path);
                  return CheckboxListTile(
                    value: isIncluded,
                    title: Text(source.name, overflow: TextOverflow.ellipsis),
                    subtitle: Text(
                      '${source.libraryName ?? context.t.review_source_upload} · ${source.path}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    secondary: Text('${source.count}'),
                    onChanged: isIncluded && includedCount == 1 ? null : (value) => toggle(source, value ?? false),
                  );
                },
              ),
          ],
        ),
      ),
    );
  }
}
