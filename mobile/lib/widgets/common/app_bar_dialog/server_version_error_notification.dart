import 'package:flutter/material.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';

class ServerVersionErrorNotification extends StatelessWidget {
  const ServerVersionErrorNotification({super.key});

  @override
  Widget build(BuildContext context) {
    const Color errorColor = Color.fromARGB(85, 253, 97, 83);

    return SizedBox(
      width: double.infinity,
      child: Container(
        decoration: BoxDecoration(
          color: errorColor,
          borderRadius: const BorderRadius.all(Radius.circular(8)),
          border: Border.all(color: errorColor, width: 0.75),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Text(
          context.t.unable_to_check_version,
          textAlign: TextAlign.start,
          maxLines: 3,
          overflow: TextOverflow.ellipsis,
          style: context.textTheme.labelLarge,
        ),
      ),
    );
  }
}
