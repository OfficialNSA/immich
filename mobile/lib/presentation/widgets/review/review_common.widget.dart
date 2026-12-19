import 'package:flutter/material.dart';
import 'package:immich_mobile/domain/models/asset/base_asset.model.dart';
import 'package:immich_mobile/domain/models/review.model.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';
import 'package:immich_mobile/extensions/datetime_extensions.dart';
import 'package:immich_mobile/generated/translations.g.dart';
import 'package:immich_mobile/presentation/widgets/images/remote_image_provider.dart';
import 'package:immich_mobile/presentation/widgets/images/thumbnail.widget.dart';
import 'package:intl/intl.dart';

IconData reviewReasonIcon(ReviewReasonType type) => switch (type) {
  ReviewReasonType.existing => Icons.folder_outlined,
  ReviewReasonType.calendar || ReviewReasonType.date => Icons.calendar_month_outlined,
  ReviewReasonType.people => Icons.people_outline,
  ReviewReasonType.place => Icons.place_outlined,
  ReviewReasonType.scene => Icons.landscape_outlined,
  ReviewReasonType.caption => Icons.notes_rounded,
  ReviewReasonType.similar => Icons.photo_library_outlined,
  ReviewReasonType.schedule || ReviewReasonType.time => Icons.schedule_rounded,
};

String reviewWeekdayName(int weekday) {
  if (weekday < 1 || weekday > 7) {
    return '';
  }
  return DateFormat.EEEE(resolvedDateTimeLocale()).format(DateTime(2024, 1, weekday));
}

String formatReviewDate(String isoDate, {bool withYear = false}) {
  final date = DateTime.tryParse(isoDate);
  if (date == null) {
    return isoDate;
  }
  final locale = resolvedDateTimeLocale();
  final weekday = DateFormat.E(locale).format(date);
  final day = withYear ? DateFormat.yMd(locale).format(date) : DateFormat.Md(locale).format(date);
  return '$weekday, $day';
}

class ReviewChip extends StatelessWidget {
  final IconData? icon;
  final String label;
  final bool isHighlighted;

  const ReviewChip({super.key, this.icon, required this.label, this.isHighlighted = false});

  @override
  Widget build(BuildContext context) {
    final foreground = isHighlighted ? context.colorScheme.onPrimaryContainer : context.colorScheme.onSurface;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: isHighlighted ? context.colorScheme.primaryContainer : context.colorScheme.surfaceContainerHighest,
        borderRadius: const BorderRadius.all(Radius.circular(12)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Icon(icon, size: 14, color: foreground), const SizedBox(width: 4)],
          Flexible(
            child: Text(
              label,
              overflow: TextOverflow.ellipsis,
              style: context.textTheme.labelSmall?.copyWith(color: foreground),
            ),
          ),
        ],
      ),
    );
  }
}

class ReviewSection extends StatelessWidget {
  final String title;
  final Widget? trailing;
  final List<Widget> children;

  const ReviewSection({super.key, required this.title, this.trailing, required this.children});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(title, style: context.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w600)),
              ),
              ?trailing,
            ],
          ),
          const SizedBox(height: 8),
          ...children,
        ],
      ),
    );
  }
}

class ReviewCard extends StatelessWidget {
  final Widget child;
  final bool isDimmed;

  const ReviewCard({super.key, required this.child, this.isDimmed = false});

  @override
  Widget build(BuildContext context) {
    return Opacity(
      opacity: isDimmed ? 0.6 : 1,
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          border: Border.all(color: context.colorScheme.outlineVariant),
          borderRadius: const BorderRadius.all(Radius.circular(12)),
        ),
        child: child,
      ),
    );
  }
}

class ReviewThumbnail extends StatelessWidget {
  final String assetId;
  final double size;
  final bool isSelected;
  final VoidCallback? onToggle;
  final VoidCallback? onOpen;
  final List<IconData> badges;

  const ReviewThumbnail({
    super.key,
    required this.assetId,
    this.size = 80,
    this.isSelected = true,
    this.onToggle,
    this.onOpen,
    this.badges = const [],
  });

  @override
  Widget build(BuildContext context) {
    final onToggle = this.onToggle;
    return SizedBox.square(
      dimension: size,
      child: ClipRRect(
        borderRadius: const BorderRadius.all(Radius.circular(6)),
        child: Stack(
          fit: StackFit.expand,
          children: [
            GestureDetector(
              onTap: onOpen,
              child: Opacity(
                opacity: isSelected ? 1 : 0.4,
                child: Thumbnail.remote(remoteId: assetId, thumbhash: ''),
              ),
            ),
            if (onToggle != null)
              Positioned(
                left: 0,
                top: 0,
                child: GestureDetector(
                  onTap: onToggle,
                  behavior: HitTestBehavior.opaque,
                  child: Padding(
                    padding: const EdgeInsets.all(4),
                    child: Icon(
                      isSelected ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded,
                      size: 20,
                      color: isSelected ? context.primaryColor : Colors.white,
                      shadows: const [Shadow(blurRadius: 4, color: Colors.black54)],
                    ),
                  ),
                ),
              ),
            if (badges.isNotEmpty)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: IgnorePointer(
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(4, 8, 4, 2),
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.bottomCenter,
                        end: Alignment.topCenter,
                        colors: [Colors.black54, Colors.transparent],
                      ),
                    ),
                    child: Row(children: [for (final badge in badges) Icon(badge, size: 12, color: Colors.white)]),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class ReviewMoreTile extends StatelessWidget {
  final String label;
  final double size;
  final VoidCallback? onTap;

  const ReviewMoreTile({super.key, required this.label, this.size = 80, this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: const BorderRadius.all(Radius.circular(6)),
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: context.colorScheme.surfaceContainerHighest,
          borderRadius: const BorderRadius.all(Radius.circular(6)),
        ),
        child: Text(label, style: context.textTheme.labelMedium),
      ),
    );
  }
}

Future<void> showReviewAssetPreview(
  BuildContext context, {
  required List<String> assetIds,
  required String initialAssetId,
  required String Function(String assetId) titleOf,
  bool Function(String assetId)? isSelected,
  void Function(String assetId)? onToggle,
}) {
  return showDialog<void>(
    context: context,
    useSafeArea: false,
    builder: (_) => _ReviewAssetPreview(
      assetIds: assetIds,
      initialIndex: assetIds.indexOf(initialAssetId).clamp(0, assetIds.length - 1),
      titleOf: titleOf,
      isSelected: isSelected,
      onToggle: onToggle,
    ),
  );
}

class _ReviewAssetPreview extends StatefulWidget {
  final List<String> assetIds;
  final int initialIndex;
  final String Function(String assetId) titleOf;
  final bool Function(String assetId)? isSelected;
  final void Function(String assetId)? onToggle;

  const _ReviewAssetPreview({
    required this.assetIds,
    required this.initialIndex,
    required this.titleOf,
    this.isSelected,
    this.onToggle,
  });

  @override
  State<_ReviewAssetPreview> createState() => _ReviewAssetPreviewState();
}

class _ReviewAssetPreviewState extends State<_ReviewAssetPreview> {
  late final PageController _controller = PageController(initialPage: widget.initialIndex);
  late int _index = widget.initialIndex;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final assetId = widget.assetIds[_index];
    final isSelected = widget.isSelected;
    final onToggle = widget.onToggle;
    final selected = isSelected?.call(assetId) ?? false;

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: Text(widget.titleOf(assetId), style: const TextStyle(fontSize: 14)),
        actions: [
          if (onToggle != null)
            IconButton(
              tooltip: context.t.review_toggle_photo,
              icon: Icon(selected ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded),
              color: selected ? context.primaryColor : Colors.white,
              onPressed: () => setState(() => onToggle(assetId)),
            ),
        ],
      ),
      body: PageView.builder(
        controller: _controller,
        itemCount: widget.assetIds.length,
        onPageChanged: (index) => setState(() => _index = index),
        itemBuilder: (_, index) => InteractiveViewer(
          child: Image(
            image: RemoteFullImageProvider(
              assetId: widget.assetIds[index],
              thumbhash: '',
              assetType: AssetType.image,
              isAnimated: false,
              previewOnly: true,
            ),
            fit: BoxFit.contain,
          ),
        ),
      ),
    );
  }
}
