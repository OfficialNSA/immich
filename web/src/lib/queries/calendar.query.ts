import { asMutation, queryClient } from '#lib/queries/client.ts';
import { QueryKeys } from '#lib/queries/query-keys.ts';
import { removeById, replaceById } from '#lib/utils/array-utils.ts';
import { createCalendar, deleteCalendar, getCalendars, syncCalendar, updateCalendar } from '@immich/sdk';
import { queryOptions } from '@tanstack/svelte-query';

export const getCalendarsQuery = () =>
  queryOptions({
    queryKey: QueryKeys.calendars(),
    queryFn: ({ signal }) => getCalendars({ signal }),
  });

export const createCalendarMutation = () =>
  asMutation(createCalendar, {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QueryKeys.calendars(), exact: true }),
    meta: { success: { toast: 'calendar_added' }, error: { toast: 'errors.unable_to_add_calendar' } },
  });

export const updateCalendarMutation = () =>
  asMutation(updateCalendar, {
    onSuccess: (calendar) => queryClient.setQueryData(getCalendarsQuery().queryKey, replaceById(calendar)),
    meta: { error: { toast: 'errors.unable_to_update_calendar' } },
  });

export const syncCalendarMutation = () =>
  asMutation(syncCalendar, {
    onSuccess: (calendar) => queryClient.setQueryData(getCalendarsQuery().queryKey, replaceById(calendar)),
    meta: { error: { toast: 'errors.unable_to_update_calendar' } },
  });

export const deleteCalendarMutation = () =>
  asMutation(deleteCalendar, {
    onSuccess: (_, [{ id }]) => queryClient.setQueryData(getCalendarsQuery().queryKey, removeById(id)),
    meta: { success: { toast: 'calendar_deleted' }, error: { toast: 'errors.unable_to_delete_calendar' } },
  });
