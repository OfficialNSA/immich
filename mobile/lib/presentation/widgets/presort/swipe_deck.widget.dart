import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:immich_mobile/extensions/build_context_extensions.dart';

enum SwipeDirection { left, right, up }

typedef SwipeCard = ({Object key, Widget child});

class SwipeDeck extends StatefulWidget {
  const SwipeDeck({
    required this.cards,
    required this.leftLabel,
    required this.rightLabel,
    required this.onSwiped,
    super.key,
  }) : assert(cards.length > 0);

  final List<SwipeCard> cards;
  final String leftLabel;
  final String rightLabel;
  final Future<void> Function(SwipeDirection direction) onSwiped;

  @override
  State<SwipeDeck> createState() => SwipeDeckState();
}

class SwipeDeckState extends State<SwipeDeck> with SingleTickerProviderStateMixin {
  static const _decideFraction = 0.3;
  static const _flingVelocity = 800.0;
  static const _maxRotation = math.pi / 15;

  late final AnimationController _controller;
  Animation<Offset>? _animation;
  Offset _offset = Offset.zero;
  Size _size = Size.zero;
  bool _isLeaving = false;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: Durations.medium1)
      ..addListener(() => setState(() => _offset = _animation?.value ?? _offset));
  }

  @override
  void didUpdateWidget(SwipeDeck oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.cards.first.key != oldWidget.cards.first.key) {
      _reset();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _reset() {
    _controller.stop();
    _animation = null;
    _offset = Offset.zero;
    _isLeaving = false;
  }

  Future<void> _animateTo(Offset target) {
    _animation = Tween(
      begin: _offset,
      end: target,
    ).animate(CurvedAnimation(parent: _controller, curve: Curves.easeOut));
    return _controller.forward(from: 0).orCancel.catchError((_) {}, test: (error) => error is TickerCanceled);
  }

  Future<void> swipe(SwipeDirection direction) async {
    if (_isLeaving) {
      return;
    }
    _isLeaving = true;
    final swipedKey = widget.cards.first.key;

    await _animateTo(switch (direction) {
      .left => Offset(-_size.width * 1.5, _offset.dy),
      .right => Offset(_size.width * 1.5, _offset.dy),
      .up => Offset(0, -_size.height * 1.5),
    });
    if (!mounted || widget.cards.first.key != swipedKey) {
      return;
    }

    try {
      await widget.onSwiped(direction);
    } catch (_) {
      if (mounted) {
        setState(_reset);
      }
      rethrow;
    }
  }

  void _onDragStart(DragStartDetails _) {
    if (!_isLeaving) {
      _controller.stop();
    }
  }

  void _onDragUpdate(DragUpdateDetails details) {
    if (!_isLeaving) {
      setState(() => _offset += Offset(details.delta.dx, 0));
    }
  }

  void _onDragEnd(DragEndDetails details) {
    if (_isLeaving) {
      return;
    }
    final velocity = details.velocity.pixelsPerSecond.dx;
    final isFling = velocity.abs() > _flingVelocity && velocity.sign == _offset.dx.sign;
    if (isFling || _offset.dx.abs() > _size.width * _decideFraction) {
      unawaited(swipe(_offset.dx > 0 ? .right : .left));
    } else {
      unawaited(_animateTo(Offset.zero));
    }
  }

  void _onDragCancel() {
    if (!_isLeaving) {
      unawaited(_animateTo(Offset.zero));
    }
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        _size = constraints.biggest;
        final progress = (_offset.dx / (_size.width * _decideFraction)).clamp(-1.0, 1.0);

        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onHorizontalDragStart: _onDragStart,
          onHorizontalDragUpdate: _onDragUpdate,
          onHorizontalDragEnd: _onDragEnd,
          onHorizontalDragCancel: _onDragCancel,
          child: Stack(
            fit: StackFit.expand,
            clipBehavior: Clip.none,
            children: [
              for (final (index, card) in widget.cards.indexed.toList().reversed)
                Transform(
                  key: ValueKey(card.key),
                  alignment: Alignment.bottomCenter,
                  transform: index == 0
                      ? (Matrix4.translationValues(_offset.dx, _offset.dy, 0)
                          ..rotateZ(_offset.dx / _size.width * _maxRotation))
                      : Matrix4.diagonal3Values(0.95, 0.95, 1),
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      card.child,
                      if (index == 0 && progress != 0)
                        _SwipeLabel(
                          label: progress > 0 ? widget.rightLabel : widget.leftLabel,
                          color: progress > 0 ? context.primaryColor : context.colorScheme.error,
                          alignment: progress > 0 ? Alignment.topLeft : Alignment.topRight,
                          opacity: progress.abs(),
                        ),
                    ],
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}

class _SwipeLabel extends StatelessWidget {
  const _SwipeLabel({required this.label, required this.color, required this.alignment, required this.opacity});

  final String label;
  final Color color;
  final Alignment alignment;
  final double opacity;

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: Align(
        alignment: alignment,
        child: Opacity(
          opacity: opacity,
          child: Container(
            margin: const EdgeInsets.all(20),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: BoxDecoration(
              color: context.colorScheme.surface.withValues(alpha: 0.85),
              border: Border.all(color: color, width: 3),
              borderRadius: const BorderRadius.all(Radius.circular(12)),
            ),
            child: Text(
              label,
              style: context.textTheme.titleLarge?.copyWith(color: color, fontWeight: FontWeight.bold),
            ),
          ),
        ),
      ),
    );
  }
}
