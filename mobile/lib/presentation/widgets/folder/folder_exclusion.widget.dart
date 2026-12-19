import 'dart:async';

import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/providers/background_sync.provider.dart';
import 'package:immich_mobile/providers/infrastructure/toast.provider.dart';
import 'package:immich_mobile/utils/error_handler.dart';

Future<bool> _confirmExclusion(BuildContext context, String folderName) async {
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(context.t.folder_exclude),
      content: Text(context.t.folder_exclude_confirmation(folder: folderName)),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text(context.t.cancel)),
        FilledButton(onPressed: () => Navigator.of(context).pop(true), child: Text(context.t.folder_exclude)),
      ],
    ),
  );
  return confirmed ?? false;
}

Future<void> setFolderExcluded(
  BuildContext context,
  WidgetRef ref, {
  required String folderPath,
  required String folderName,
  required bool isExcluded,
  required VoidCallback onChanged,
}) async {
  final folders = ref.read(Store.folders);
  final mainAlbums = ref.read(Store.mainAlbums);
  final backgroundSync = ref.read(backgroundSyncProvider);
  final toastService = ref.read(toastServiceProvider);
  final successMessage = isExcluded ? context.t.folder_excluded : context.t.folder_included;
  final errorMessage = isExcluded
      ? context.t.errors.unable_to_exclude_folder
      : context.t.errors.unable_to_include_folder;

  if (isExcluded && !await _confirmExclusion(context, folderName)) {
    return;
  }

  try {
    await (isExcluded ? folders.exclude(folderPath) : folders.include(folderPath));
    toastService.success(successMessage);
    onChanged();
    unawaited(mainAlbums.refresh());
    unawaited(backgroundSync.syncRemote(enqueue: true));
  } catch (error, stack) {
    handleError(error, stack: stack, description: errorMessage);
  }
}

class FolderExclusionMenu extends ConsumerWidget {
  final String folderPath;
  final String folderName;
  final bool isExcluded;
  final VoidCallback onChanged;

  const FolderExclusionMenu({
    super.key,
    required this.folderPath,
    required this.folderName,
    required this.isExcluded,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return PopupMenuButton<bool>(
      tooltip: context.t.show_folder_options,
      icon: const Icon(Icons.more_vert_rounded),
      onSelected: (exclude) => setFolderExcluded(
        context,
        ref,
        folderPath: folderPath,
        folderName: folderName,
        isExcluded: exclude,
        onChanged: onChanged,
      ),
      itemBuilder: (context) => [
        PopupMenuItem(
          value: !isExcluded,
          child: ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(isExcluded ? Icons.visibility_outlined : Icons.visibility_off_outlined),
            title: Text(isExcluded ? context.t.folder_include : context.t.folder_exclude),
          ),
        ),
      ],
    );
  }
}

class FolderExcludedBanner extends ConsumerWidget {
  final String folderPath;
  final String folderName;
  final VoidCallback onChanged;

  const FolderExcludedBanner({super.key, required this.folderPath, required this.folderName, required this.onChanged});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.colorScheme.secondaryContainer,
        borderRadius: const BorderRadius.all(Radius.circular(12)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.folder_off_outlined, color: context.colorScheme.onSecondaryContainer),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  context.t.folder_excluded_description,
                  style: context.textTheme.bodyMedium?.copyWith(color: context.colorScheme.onSecondaryContainer),
                ),
              ),
            ],
          ),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton.icon(
              icon: const Icon(Icons.visibility_outlined),
              label: Text(context.t.folder_include),
              onPressed: () => setFolderExcluded(
                context,
                ref,
                folderPath: folderPath,
                folderName: folderName,
                isExcluded: false,
                onChanged: onChanged,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
