class Calendar {
  final String id;
  final String name;
  final String? url;
  final int eventCount;
  final DateTime? syncedAt;
  final String? syncError;

  const Calendar({
    required this.id,
    required this.name,
    required this.eventCount,
    this.url,
    this.syncedAt,
    this.syncError,
  });

  bool get isFromUrl => url != null;
}
