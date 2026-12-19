import 'dart:async';

import 'package:auto_route/auto_route.dart';
import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/store.dart';
import 'package:immich_mobile/extensions/datetime_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/providers/infrastructure/album.provider.dart';
import 'package:immich_mobile/routing/router.dart';
import 'package:immich_mobile/utils/error_handler.dart';
import 'package:intl/intl.dart';

typedef EventDraft = ({DateTime date, String name});

Future<bool> createEventWithDialog(BuildContext context, WidgetRef ref, {List<String> assetIds = const []}) async {
  final albumNotifier = ref.read(remoteAlbumProvider.notifier);
  final mainAlbums = ref.read(Store.mainAlbums);
  final draft = await showDialog<EventDraft>(context: context, builder: (_) => const CreateEventDialog());
  if (draft == null) {
    return false;
  }

  try {
    final album = await albumNotifier.createEvent(name: draft.name, date: draft.date, assetIds: assetIds);
    unawaited(mainAlbums.refresh());
    if (context.mounted) {
      unawaited(context.pushRoute(RemoteAlbumRoute(album: album)));
    }
    return true;
  } catch (error, stack) {
    handleError(error, stack: stack, description: 'Failed to create event');
    return false;
  }
}

class CreateEventDialog extends StatefulWidget {
  const CreateEventDialog({super.key});

  @override
  State<CreateEventDialog> createState() => _CreateEventDialogState();
}

class _CreateEventDialogState extends State<CreateEventDialog> {
  final _nameController = TextEditingController();
  DateTime _date = DateUtils.dateOnly(DateTime.now());

  @override
  void dispose() {
    _nameController.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(1900),
      lastDate: DateTime(DateTime.now().year + 10),
    );
    if (picked != null) {
      setState(() => _date = picked);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(context.t.create_event),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.calendar_month_outlined),
            title: Text(context.t.date),
            subtitle: Text(DateFormat.yMMMEd(resolvedDateTimeLocale()).format(_date)),
            onTap: _pickDate,
          ),
          TextField(
            controller: _nameController,
            autofocus: true,
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(labelText: context.t.name),
            onSubmitted: (_) => _submit(),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: Text(context.t.cancel)),
        FilledButton(onPressed: _submit, child: Text(context.t.create)),
      ],
    );
  }

  void _submit() {
    Navigator.of(context).pop<EventDraft>((date: _date, name: _nameController.text.trim()));
  }
}
