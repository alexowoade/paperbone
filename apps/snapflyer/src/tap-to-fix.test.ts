import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fix from './utils/tap-to-fix.js';
import * as vision from './utils/vision.js';
import { hasCalendarDate } from './utils/scan.js';
import App from './App.tsx';
import { render, button, buttons, click, type, field, pickFile, waitFor, text, type Rendered } from '../../../test/react-dom.js';
import type { VisionResponse } from './utils/vision.js';
import type { EventData } from './types.js';

vi.mock('./utils/vision.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/vision.js')>();
  return { ...actual, readPhoto: vi.fn() };
});

// Colour extraction decodes the photo on a canvas, which jsdom cannot do; give it a fixed palette.
vi.mock('./utils/theme.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/theme.js')>();
  return {
    ...actual,
    extractThemeFromFile: vi.fn(async () => ({ colors: ['#1d4ed8', '#facc15'], background: '#0b1026', foreground: '#f8fafc' })),
  };
});

function flyer(event: VisionResponse['event'], type: VisionResponse['type'] = 'event-flyer'): VisionResponse {
  return {
    type,
    confidence: 0.9,
    currency: null,
    items: [],
    event,
    metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  };
}

const LAGOS_EVENT: EventData = {
  id: 'e1',
  title: 'Tech Meetup',
  date: '2026-12-20T18:00:00+01:00',
  timezone: 'Africa/Lagos',
  location: 'Co-Creation Hub, Lagos',
  venuePlusCode: '6FR5CHXQ+M2',
  venueCoords: { lat: 6.5, lng: 3.4 },
  landmark: 'Near Eko Hotel',
  description: 'Talks',
  colors: ['#e879f9'],
  price: 25,
  currency: 'USD',
};

// ============================================================================
// Field rules
// ============================================================================

describe('Tap-to-Fix event fields', () => {
  it('starts from what the worker read, with missing fields empty', () => {
    expect(fix.fieldsFromReply(flyer({ title: 'Owambe', date: null, venue: 'Hall B' }))).toEqual({
      title: 'Owambe', date: '', venue: 'Hall B',
    });
    expect(fix.fieldsFromReply(flyer(null))).toEqual({ title: '', date: '', venue: '' });
  });

  it('writes a calendar date in local time that reads back as the same moment', () => {
    const fields = fix.fieldsFromEvent(LAGOS_EVENT);
    expect(new Date(fields.date).getTime()).toBe(new Date(LAGOS_EVENT.date).getTime());
    expect(fix.describeDate(fields.date).calendar).toBe(true);
  });

  it('shows the scan placeholders as empty fields', () => {
    const event = { ...LAGOS_EVENT, title: 'Untitled event', date: 'Date not on flyer', location: 'Venue not on flyer' };
    expect(fix.fieldsFromEvent(event)).toEqual({ title: '', date: '', venue: '' });
  });

  it('requires only the title', () => {
    expect(fix.checkFields({ title: ' ', date: '', venue: '' })).toEqual({ title: 'Enter the event title.' });
    expect(fix.checkFields({ title: 'Party', date: '', venue: '' })).toEqual({});
  });

  it('builds a new event from the fields, the same way a scan does', () => {
    const event = fix.applyFields(
      { title: ' Afrobeats Night ', date: 'December 20, 2026 18:00', venue: 'Hall B, 6fr5chxq+m2' },
      { base: null, initial: { title: '', date: '', venue: '' }, colors: ['#111111'], timezone: 'UTC', id: 'f1' },
    );
    expect(event).toMatchObject({
      id: 'f1',
      title: 'Afrobeats Night',
      date: new Date('December 20, 2026 18:00').toISOString(),
      timezone: 'UTC',
      location: 'Hall B, 6fr5chxq+m2',
      venuePlusCode: '6FR5CHXQ+M2',
      colors: ['#111111'],
    });
  });

  it('keeps a date without a year as printed text, and fills placeholders for empty fields', () => {
    const event = fix.applyFields(
      { title: 'Owambe', date: 'Every Friday', venue: '' },
      { base: null, initial: { title: '', date: '', venue: '' }, colors: [], timezone: 'UTC', id: 'f2' },
    );
    expect(event.date).toBe('Every Friday');
    expect(hasCalendarDate(event)).toBe(false);
    expect(event.location).toBe('Venue not on flyer');
    expect(event.venuePlusCode).toBeUndefined();
  });

  it('keeps the time zone, pin and landmark of fields left unchanged', () => {
    const initial = fix.fieldsFromEvent(LAGOS_EVENT);
    const event = fix.applyFields(
      { ...initial, title: 'Tech Meetup Party' },
      { base: LAGOS_EVENT, initial, colors: [], timezone: 'America/New_York', id: 'ignored' },
    );
    expect(event).toEqual({ ...LAGOS_EVENT, title: 'Tech Meetup Party' });
  });

  it('drops the old pin when the venue changes, and reads a changed date in local time', () => {
    const initial = fix.fieldsFromEvent(LAGOS_EVENT);
    const event = fix.applyFields(
      { title: initial.title, date: 'January 5, 2027 19:30', venue: 'Freedom Park' },
      { base: LAGOS_EVENT, initial, colors: [], timezone: 'America/New_York', id: 'ignored' },
    );
    expect(event.date).toBe(new Date('January 5, 2027 19:30').toISOString());
    expect(event.timezone).toBe('America/New_York');
    expect(event.location).toBe('Freedom Park');
    expect(event.venuePlusCode).toBeUndefined();
    expect(event.venueCoords).toBeUndefined();
    expect(event.landmark).toBe('');
    expect(event.price).toBe(25); // fields the screen does not edit are kept
  });
});

// ============================================================================
// The screen, driven through the app
// ============================================================================

describe('Tap-to-Fix screen in SnapFlyer', () => {
  let app: Rendered;
  const readPhoto = vi.mocked(vision.readPhoto);
  const photo = () => new File([new Uint8Array([0xff, 0xd8, 0xff])], 'flyer.jpg', { type: 'image/jpeg' });

  beforeEach(async () => {
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    app = await render(App);
  });

  afterEach(() => {
    app.unmount();
    readPhoto.mockReset();
    vi.restoreAllMocks();
  });

  const c = () => app.container;
  const fieldButtons = () => buttons(c(), /^Edit (event title|date and time|venue):/).map(b => b.getAttribute('aria-label'));
  const poster = () => text(c().querySelector('.poster')!);

  async function scan() {
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, photo());
    await waitFor(() => expect(c().textContent).toMatch(/Check the event details/));
  }

  async function edit(label: string, value: string) {
    await click(button(c(), `Edit ${label.toLowerCase()}:`));
    await type(field(c(), label), value);
    await click(button(c(), /^Done$/));
  }

  it('opens after a scan, and saving rebuilds the event page from the corrected details', async () => {
    readPhoto.mockResolvedValueOnce(flyer({ title: 'Afrobeats Nite', date: 'December 20, 2026 18:00', venue: 'Hall B' }));
    await scan();

    expect(fieldButtons()).toEqual([
      'Edit event title: Afrobeats Nite',
      'Edit date and time: December 20, 2026 18:00',
      'Edit venue: Hall B',
    ]);
    expect(c().textContent).toContain('Calendar date');
    expect(buttons(c(), 'View the event page')).toHaveLength(0); // not built until saved

    await edit('Event title', 'Afrobeats Night');
    await edit('Venue', 'Hall B, 6FR5CHXQ+M2');
    await click(button(c(), 'Save event page'));

    expect(poster()).toContain('Afrobeats Night');
    expect(poster()).toContain('Sunday, December 20, 2026');
    expect(poster()).toContain('Hall B, 6FR5CHXQ+M2');
    expect(c().textContent).toContain('Findable without a street address'); // venue pin from the corrected venue
  });

  it('shows the hint for a date it cannot place on a calendar', async () => {
    readPhoto.mockResolvedValueOnce(flyer({ title: 'Owambe', date: 'Sat 20 Dec', venue: null }));
    await scan();
    expect(c().textContent).toContain('Kept as printed text');
    await click(button(c(), 'Edit date and time:'));
    expect(c().textContent).toContain('Include the year, such as December 20, 2026 18:00, for a calendar file.');
    await type(field(c(), 'Date and time'), 'December 20, 2026 18:00');
    expect(c().textContent).toMatch(/Read as Sunday, December 20, 2026 at 6:00\s?PM, your time\./);
  });

  it('opens empty when the vision router fails, so the details can be typed in', async () => {
    readPhoto.mockRejectedValueOnce(new vision.VisionError('All vision providers unavailable. Use local Tap-to-Fix.'));
    await scan();

    expect(c().textContent).toContain('All vision providers unavailable. Use local Tap-to-Fix. Type the title, date and venue in below from the photo.');
    expect(fieldButtons()).toEqual(['Edit event title: empty', 'Edit date and time: empty', 'Edit venue: empty']);
    // Colours are read on the device, so the flyer's palette still applies.
    expect(c().textContent).toContain('2 colours packed');

    // The title is required: saving without it opens the title box.
    await click(button(c(), 'Save event page'));
    expect(c().textContent).toContain('Enter the event title.');
    await type(field(c(), 'Event title'), 'Owambe');
    await click(button(c(), /^Done$/));
    await edit('Date and time', 'Every Friday');
    await click(button(c(), 'Save event page'));

    expect(poster()).toContain('Owambe');
    expect(poster()).toContain('Every Friday');
    expect(poster()).toContain('Venue not on flyer');
  });

  it('opens with a note when the photo is not a flyer', async () => {
    readPhoto.mockResolvedValueOnce(flyer(null, 'price-list'));
    await scan();
    expect(c().textContent).toContain('This looks like a price list, not an event flyer. Type the details in below');
  });

  it('edits an existing event page, keeping its pin while the venue is unchanged', async () => {
    readPhoto.mockRejectedValueOnce(new vision.VisionError('Could not reach the vision service. Check your connection.'));
    await scan();
    await click(button(c(), 'Use the demo flyer instead'));
    expect(poster()).toContain('Tech Meetup Celebration');

    await click(button(c(), 'Edit title, date or venue'));
    expect(fieldButtons()[0]).toBe('Edit event title: Tech Meetup Celebration');
    expect(fieldButtons()[2]).toBe('Edit venue: Co-Creation Hub, Lagos');

    await edit('Event title', 'Tech Meetup Year-End');
    await click(button(c(), 'Save event page'));
    expect(poster()).toContain('Tech Meetup Year-End');
    expect(poster()).toContain('Near Eko Hotel & Suites');
    expect(c().textContent).toContain('6FR5CHXQ+M2');

    await click(button(c(), 'Edit title, date or venue'));
    await edit('Venue', 'Freedom Park, Lagos');
    await click(button(c(), 'Save event page'));
    expect(poster()).toContain('Freedom Park, Lagos');
    expect(c().textContent).not.toContain('6FR5CHXQ+M2');
  });

  it('keeps the event page when changes are discarded', async () => {
    readPhoto.mockResolvedValueOnce(flyer({ title: 'Owambe', date: null, venue: null }));
    await scan();
    await click(button(c(), 'Save event page'));
    await click(button(c(), 'Edit title, date or venue'));
    await edit('Event title', 'Something else');
    await click(button(c(), 'Discard changes'));
    await click(button(c(), /Flyer$/));
    expect(poster()).toContain('Owambe');
  });
});
