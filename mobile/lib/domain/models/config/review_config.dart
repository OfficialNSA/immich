import 'package:flutter/foundation.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'review_config.freezed.dart';

@freezed
abstract class ReviewConfig with _$ReviewConfig {
  const factory ReviewConfig({@Default([]) List<String> excludedSources}) = _ReviewConfig;
}
