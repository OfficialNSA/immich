import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/extensions/theme_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/providers/backup/presort.provider.dart';
import 'package:immich_mobile/providers/infrastructure/settings.provider.dart';
import 'package:immich_mobile/utils/error_handler.dart';

class PresortToggle extends ConsumerStatefulWidget {
  const PresortToggle({super.key});

  @override
  ConsumerState<PresortToggle> createState() => _PresortToggleState();
}

class _PresortToggleState extends ConsumerState<PresortToggle> {
  bool _isSaving = false;

  Future<void> _onToggle(bool isEnabled) async {
    setState(() => _isSaving = true);
    try {
      await ref.read(presortProvider.notifier).setEnabled(isEnabled);
    } catch (error, stack) {
      handleError(error, stack: stack, description: 'Failed to change presorting');
    } finally {
      if (mounted) {
        setState(() => _isSaving = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final isEnabled = ref.watch(appConfigProvider.select((config) => config.backup.presort));

    return SwitchListTile.adaptive(
      contentPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 4),
      secondary: _isSaving
          ? const SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 2))
          : Icon(Icons.swipe_outlined, color: context.primaryColor),
      title: Text(context.t.presort, style: context.textTheme.titleMedium),
      subtitle: Text(
        context.t.presort_description,
        style: context.textTheme.bodySmall?.copyWith(color: context.colorScheme.onSurfaceSecondary),
      ),
      value: isEnabled,
      onChanged: _isSaving ? null : _onToggle,
    );
  }
}
