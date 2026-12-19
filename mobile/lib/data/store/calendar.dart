import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/server/calendar.dart';
import 'package:immich_mobile/data/store/util/cache.dart';
import 'package:immich_mobile/domain/models/calendar.model.dart';

extension type const CalendarStore._(Provider<CalendarMutations> _provider) implements Provider<CalendarMutations> {
  static final CalendarStore instance = CalendarStore._(Provider((ref) => CalendarMutations._(ref)));

  AutoDisposeFutureProvider<List<Calendar>> all() => _allProvider;
}

final _allProvider = FutureProvider.autoDispose<List<Calendar>>(
  (ref) => ref.watch(calendarApiRepositoryProvider).getAll(),
);

class CalendarMutations extends StoreMutations {
  const CalendarMutations._(super.ref);

  Future<Calendar> addFromUrl(String name, String url) async {
    final calendar = await read(calendarApiRepositoryProvider).createFromUrl(name, url);
    invalidate(_allProvider);
    return calendar;
  }

  Future<Calendar> sync(String id) async {
    final calendar = await read(calendarApiRepositoryProvider).sync(id);
    invalidate(_allProvider);
    return calendar;
  }

  Future<void> delete(String id) async {
    await read(calendarApiRepositoryProvider).delete(id);
    invalidate(_allProvider);
  }
}
