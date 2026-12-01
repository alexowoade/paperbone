import { describe, it, expect } from 'vitest';
import { parseVisionResponse } from './utils/vision.js';
import { toEventData, printedDateToIso, hasCalendarDate } from './utils/scan.js';

function flyer(event: unknown) {
  return parseVisionResponse({
    type: 'event-flyer',
    confidence: 0.9,
    currency: null,
    items: [],
    event,
    metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  })!;
}

describe('printedDateToIso', () => {
  it('converts a printed date that names a year', () => {
    expect(printedDateToIso('December 20, 2026 18:00')).toBe(new Date('December 20, 2026 18:00').toISOString());
  });

  it('keeps dates without a year as text', () => {
    expect(printedDateToIso('Sat 20 Dec')).toBeNull();
    expect(printedDateToIso('Every Friday')).toBeNull();
  });

  it('starts a printed date range on its first date', () => {
    expect(printedDateToIso('20th - 22nd December 2026')).toBe(new Date(2026, 11, 20).toISOString());
  });
});

describe('toEventData', () => {
  it('builds the event from title, date and venue, with a plus code from the venue text', () => {
    const event = toEventData(
      flyer({ title: 'Afrobeats Night', date: 'December 20, 2026 18:00', venue: 'Hall B, 6FR5CHXQ+M2' }),
      ['#e879f9'],
      'Africa/Lagos',
      'flyer-1',
    )!;
    expect(event.title).toBe('Afrobeats Night');
    expect(hasCalendarDate(event)).toBe(true);
    expect(event.location).toBe('Hall B, 6FR5CHXQ+M2');
    expect(event.venuePlusCode).toBe('6FR5CHXQ+M2');
    expect(event.timezone).toBe('Africa/Lagos');
    expect(event.colors).toEqual(['#e879f9']);
  });

  it('keeps an unparseable date as printed and marks it as no calendar date', () => {
    const event = toEventData(flyer({ title: 'Owambe', date: 'Every Friday', venue: null }), [], 'UTC', 'flyer-2')!;
    expect(event.date).toBe('Every Friday');
    expect(hasCalendarDate(event)).toBe(false);
    expect(event.location).toBe('Venue not on flyer');
    expect(event.venuePlusCode).toBeUndefined();
  });

  it('returns null when nothing was read', () => {
    expect(toEventData(flyer(null), [], 'UTC', 'x')).toBeNull();
    expect(toEventData(flyer({ title: null, date: null, venue: null }), [], 'UTC', 'x')).toBeNull();
  });
});
