import { parseIcs, toIcsUrl } from 'src/utils/ical.js';

const calendar = (events: string) => `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//test//EN
BEGIN:VTIMEZONE
TZID:Europe/Berlin
BEGIN:STANDARD
DTSTART:19701025T030000
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:19700329T020000
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
END:VTIMEZONE
${events}
END:VCALENDAR`;

describe('ical', () => {
  it('should parse timed events with a time zone', () => {
    const events = parseIcs(
      calendar(`BEGIN:VEVENT
UID:1
SUMMARY:Hochzeit Lisa & Tom
LOCATION:Stuttgart
DTSTART;TZID=Europe/Berlin:20250913T140000
DTEND;TZID=Europe/Berlin:20250913T230000
END:VEVENT`),
    );

    expect(events).toEqual([
      {
        title: 'Hochzeit Lisa & Tom',
        location: 'Stuttgart',
        startAt: new Date('2025-09-13T12:00:00.000Z'),
        endAt: new Date('2025-09-13T21:00:00.000Z'),
        isAllDay: false,
      },
    ]);
  });

  it('should keep all day events on their date', () => {
    const [event] = parseIcs(
      calendar(`BEGIN:VEVENT
UID:2
SUMMARY:Urlaub
DTSTART;VALUE=DATE:20250801
DTEND;VALUE=DATE:20250815
END:VEVENT`),
    );

    expect(event).toMatchObject({
      startAt: new Date('2025-08-01T00:00:00.000Z'),
      endAt: new Date('2025-08-15T00:00:00.000Z'),
      isAllDay: true,
    });
  });

  it('should expand recurring events and apply exceptions', () => {
    const events = parseIcs(
      calendar(`BEGIN:VEVENT
UID:3
SUMMARY:Geburtstag Anna
DTSTART;VALUE=DATE:20200510
DTEND;VALUE=DATE:20200511
RRULE:FREQ=YEARLY;COUNT=3
END:VEVENT
BEGIN:VEVENT
UID:3
RECURRENCE-ID;VALUE=DATE:20210510
SUMMARY:Geburtstag Anna (verschoben)
DTSTART;VALUE=DATE:20210512
DTEND;VALUE=DATE:20210513
END:VEVENT`),
    );

    expect(events.map(({ title, startAt }) => [title, new Date(startAt).toISOString().slice(0, 10)])).toEqual([
      ['Geburtstag Anna', '2020-05-10'],
      ['Geburtstag Anna (verschoben)', '2021-05-12'],
      ['Geburtstag Anna', '2022-05-10'],
    ]);
  });

  it('should skip events without a title', () => {
    expect(
      parseIcs(
        calendar(`BEGIN:VEVENT
UID:4
DTSTART;VALUE=DATE:20250801
END:VEVENT`),
      ),
    ).toEqual([]);
  });

  it('should convert webcal addresses', () => {
    expect(toIcsUrl('webcal://example.com/basic.ics')).toBe('https://example.com/basic.ics');
  });
});
