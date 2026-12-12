import { ReviewReasonType } from 'src/dtos/review.dto.js';
import { buildReviewSuggestions, countSignals, matchCalendarEvents, rankScenes } from 'src/utils/review-suggestions.js';

describe('review suggestions', () => {
  describe('countSignals', () => {
    it('should count every value once per asset', () => {
      expect(countSignals([['Anna', 'Anna', 'Ben'], ['Anna'], []], 5)).toEqual([
        { label: 'Anna', count: 2 },
        { label: 'Ben', count: 1 },
      ]);
    });
  });

  describe('matchCalendarEvents', () => {
    const asset = { fileCreatedAt: new Date('2025-09-13T12:00:00Z'), localDateTime: new Date('2025-09-13T14:00:00Z') };

    it('should match timed events with a margin and all day events by date', () => {
      const matches = matchCalendarEvents(
        [
          {
            title: 'Kaffee',
            location: null,
            startAt: new Date('2025-09-13T12:30:00Z'),
            endAt: new Date('2025-09-13T13:00:00Z'),
            isAllDay: false,
            calendarName: 'A',
          },
          {
            title: 'Gestern',
            location: null,
            startAt: new Date('2025-09-12T00:00:00Z'),
            endAt: new Date('2025-09-13T00:00:00Z'),
            isAllDay: true,
            calendarName: 'A',
          },
          {
            title: 'Wochenende',
            location: null,
            startAt: new Date('2025-09-13T00:00:00Z'),
            endAt: new Date('2025-09-15T00:00:00Z'),
            isAllDay: true,
            calendarName: 'A',
          },
        ],
        [asset],
      );

      expect(matches.map(({ title }) => title)).toEqual(['Kaffee', 'Wochenende']);
    });
  });

  describe('rankScenes', () => {
    it('should pick the scenes closest to the images', () => {
      const scenes = [
        { label: 'Strand', prompt: 'beach' },
        { label: 'Berge', prompt: 'mountains' },
      ];
      const ranked = rankScenes(
        [
          [1, 0],
          [0.9, 0.1],
        ],
        [
          [1, 0],
          [0, 1],
        ],
        scenes,
      );

      expect(ranked[0].label).toBe('Strand');
      expect(ranked[0].score).toBeGreaterThan(0.9);
    });
  });

  describe('buildReviewSuggestions', () => {
    it('should combine scenes, people and places', () => {
      const suggestions = buildReviewSuggestions({
        date: '2025-05-10',
        endDate: '2025-05-12',
        total: 4,
        mainAlbums: [],
        calendarEvents: [],
        people: [{ label: 'Anna', count: 4 }],
        places: [{ label: 'Rom', count: 3 }],
        scenes: [{ label: 'Geburtstag', score: 0.4, withPeople: true }],
      });

      expect(suggestions.map(({ folderPath }) => folderPath)).toEqual([
        '2025/2025-05-10 Geburtstag Anna',
        '2025/2025-05-10 Geburtstag Rom',
        '2025/2025-05-10 Urlaub Rom',
        '2025/2025-05-10 Anna',
        '2025/2025-05-10 Rom',
        '2025/2025-05-10 Geburtstag',
      ]);
      expect(suggestions[0].reasons).toEqual([
        { type: ReviewReasonType.Scene, label: 'Geburtstag' },
        { type: ReviewReasonType.People, label: 'Anna' },
      ]);
    });

    it('should fall back to the date', () => {
      const suggestions = buildReviewSuggestions({
        date: '2025-05-10',
        endDate: '2025-05-10',
        total: 1,
        mainAlbums: [],
        calendarEvents: [],
        people: [],
        places: [],
        scenes: [],
      });

      expect(suggestions).toEqual([
        {
          albumName: '2025-05-10',
          folderPath: '2025/2025-05-10',
          albumId: null,
          reasons: [{ type: ReviewReasonType.Date, label: '2025-05-10' }],
        },
      ]);
    });
  });
});
