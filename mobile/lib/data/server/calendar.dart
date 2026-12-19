import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:immich_mobile/data/server/api_repository.dart';
import 'package:immich_mobile/domain/models/calendar.model.dart';
import 'package:immich_mobile/providers/api.provider.dart';
import 'package:openapi/api.dart';

final calendarApiRepositoryProvider = Provider(
  (ref) => CalendarApiRepository(ref.watch(apiServiceProvider).calendarsApi),
);

class CalendarApiRepository extends ApiRepository {
  final CalendarsApi _api;

  const CalendarApiRepository(this._api);

  Future<List<Calendar>> getAll() async {
    final response = await checkNull(_api.getCalendars());
    return response.map(_toCalendar).toList();
  }

  Future<Calendar> createFromUrl(String name, String url) async {
    final response = await checkNull(_api.createCalendar(CalendarCreateDto(name: name, url: Optional.present(url))));
    return _toCalendar(response);
  }

  Future<Calendar> sync(String id) async {
    final response = await checkNull(_api.syncCalendar(id));
    return _toCalendar(response);
  }

  Future<void> delete(String id) => _api.deleteCalendar(id);

  static Calendar _toCalendar(CalendarResponseDto dto) => Calendar(
    id: dto.id,
    name: dto.name,
    url: dto.url,
    eventCount: dto.eventCount,
    syncedAt: dto.syncedAt,
    syncError: dto.syncError,
  );
}
