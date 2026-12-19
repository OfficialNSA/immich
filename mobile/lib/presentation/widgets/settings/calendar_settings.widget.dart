import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/domain/models/calendar.model.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/extensions/datetime_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/providers/infrastructure/toast.provider.dart';
import 'package:immich_mobile/utils/error_handler.dart';
import 'package:intl/intl.dart';

class CalendarSettings extends ConsumerWidget {
  const CalendarSettings({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final calendars = ref.watch(Store.calendars.all());

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(context.t.calendars_setting_description, style: context.textTheme.bodyMedium),
        const SizedBox(height: 16),
        calendars.when(
          data: (calendars) => calendars.isEmpty
              ? Text(context.t.calendar_none, style: context.textTheme.bodySmall)
              : Column(children: [for (final calendar in calendars) _CalendarTile(calendar: calendar)]),
          error: (_, _) => Text(context.t.scaffold_body_error_occurred),
          loading: () => const Center(child: CircularProgressIndicator()),
        ),
        const SizedBox(height: 16),
        const _AddCalendarForm(),
      ],
    );
  }
}

class _CalendarTile extends ConsumerWidget {
  final Calendar calendar;

  const _CalendarTile({required this.calendar});

  String _describe(BuildContext context) {
    final syncedAt = calendar.syncedAt;
    final synced = syncedAt == null
        ? '–'
        : DateFormat.yMMMd(resolvedDateTimeLocale()).add_Hm().format(syncedAt.toLocal());
    final source = calendar.isFromUrl ? context.t.calendar_source_url : context.t.calendar_source_file;
    return '$source · ${context.t.calendar_summary(count: calendar.eventCount, synced: synced)}';
  }

  Future<void> _sync(WidgetRef ref) async {
    try {
      await ref.read(Store.calendars).sync(calendar.id);
    } catch (error, stack) {
      handleError(error, stack: stack, description: 'Failed to sync calendar');
    }
  }

  Future<void> _delete(BuildContext context, WidgetRef ref) async {
    final toastService = ref.read(toastServiceProvider);
    final message = context.t.calendar_deleted;
    try {
      await ref.read(Store.calendars).delete(calendar.id);
      toastService.success(message);
    } catch (error, stack) {
      handleError(error, stack: stack, description: 'Failed to delete calendar');
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final syncError = calendar.syncError;

    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        side: BorderSide(color: context.colorScheme.outlineVariant),
        borderRadius: const BorderRadius.all(Radius.circular(12)),
      ),
      child: ListTile(
        title: Text(calendar.name, overflow: TextOverflow.ellipsis),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(_describe(context)),
            if (syncError != null) Text(syncError, style: TextStyle(color: context.colorScheme.error)),
          ],
        ),
        trailing: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (calendar.isFromUrl)
              IconButton(
                tooltip: context.t.refresh,
                icon: const Icon(Icons.refresh_rounded),
                onPressed: () => _sync(ref),
              ),
            IconButton(
              tooltip: context.t.delete,
              icon: Icon(Icons.delete_outline_rounded, color: context.colorScheme.error),
              onPressed: () => _delete(context, ref),
            ),
          ],
        ),
      ),
    );
  }
}

class _AddCalendarForm extends ConsumerStatefulWidget {
  const _AddCalendarForm();

  @override
  ConsumerState<_AddCalendarForm> createState() => _AddCalendarFormState();
}

class _AddCalendarFormState extends ConsumerState<_AddCalendarForm> {
  final _nameController = TextEditingController();
  final _urlController = TextEditingController();
  bool _isBusy = false;

  @override
  void initState() {
    super.initState();
    _nameController.addListener(_rebuild);
    _urlController.addListener(_rebuild);
  }

  @override
  void dispose() {
    _nameController.dispose();
    _urlController.dispose();
    super.dispose();
  }

  void _rebuild() => setState(() {});

  bool get _canAdd => _nameController.text.trim().isNotEmpty && _urlController.text.trim().isNotEmpty && !_isBusy;

  Future<void> _add() async {
    final toastService = ref.read(toastServiceProvider);
    final message = context.t.calendar_added;
    setState(() => _isBusy = true);
    try {
      await ref.read(Store.calendars).addFromUrl(_nameController.text.trim(), _urlController.text.trim());
      toastService.success(message);
      _nameController.clear();
      _urlController.clear();
    } catch (error, stack) {
      handleError(error, stack: stack, description: 'Failed to add calendar');
    } finally {
      if (mounted) {
        setState(() => _isBusy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.colorScheme.surfaceContainerHigh,
        borderRadius: const BorderRadius.all(Radius.circular(12)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            controller: _nameController,
            decoration: InputDecoration(labelText: context.t.name),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _urlController,
            keyboardType: TextInputType.url,
            decoration: InputDecoration(
              labelText: context.t.calendar_url,
              helperText: context.t.calendar_url_description,
              helperMaxLines: 3,
            ),
          ),
          const SizedBox(height: 12),
          Align(
            alignment: Alignment.centerRight,
            child: FilledButton.icon(
              icon: _isBusy
                  ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.event_available_outlined),
              label: Text(context.t.calendar_add),
              onPressed: _canAdd ? _add : null,
            ),
          ),
        ],
      ),
    );
  }
}
