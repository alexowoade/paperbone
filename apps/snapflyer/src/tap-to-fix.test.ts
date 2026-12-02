import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fix from './utils/tap-to-fix.js';
import * as vision from './utils/vision.js';
import { hasCalendarDate } from './utils/scan.js';
import App from './App.tsx';
import { render, button, buttons, click, type, field, pickFile, waitFor, text, type Rendered } from '../../../test/react-dom.js';
import type { VisionResponse, VisionEvent } from './utils/vision.js';
import type { EventData } from './types.js';
import type { EventFields } from './utils/tap-to-fix.js';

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

function flyer(event: Partial<VisionEvent> | null, type: VisionResponse['type'] = 'event-flyer'): VisionResponse {
  return {
    type,
    confidence: 0.9,
    currency: null,
    items: [],
    event: event && { title: null, date: null, startTime: null, endTime: null, timezone: null, venue: null, ...event },
    metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  };
}

const EMPTY: EventFields = { title: '', date: '', startTime: '', endTime: '', timezone: '', venue: '' };
const fields = (f: Partial<EventFields>): EventFields => ({ ...EMPTY, ...f });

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
    expect(fix.fieldsFromReply(flyer({ title: 'Owambe', venue: 'Hall B', startTime: '14H', timezone: 'Europe/Brussels' }))).toEqual(
      fields({ title: 'Owambe', venue: 'Hall B', startTime: '14H', timezone: 'Europe/Brussels' }),
    );
    expect(fix.fieldsFromReply(flyer(null))).toEqual(EMPTY);
  });

  it('writes an existing calendar date back as editable date, time and zone', () => {
    expect(fix.fieldsFromEvent(LAGOS_EVENT)).toEqual({
      title: 'Tech Meetup', date: 'December 20, 2026', startTime: '18:00', endTime: '', timezone: 'Africa/Lagos', venue: 'Co-Creation Hub, Lagos',
    });
  });

  it('shows the scan placeholders as empty fields', () => {
    const event = { ...LAGOS_EVENT, title: 'Untitled event', date: 'Date not on flyer', location: 'Venue not on flyer' };
    expect(fix.fieldsFromEvent(event)).toMatchObject({ title: '', date: '', venue: '' });
  });

  it('requires the title, and readable times and zone when they are given', () => {
    expect(fix.checkFields(fields({ title: ' ' }))).toEqual({ title: 'Enter the event title.' });
    expect(fix.checkFields(fields({ title: 'Party' }))).toEqual({});
    expect(fix.checkFields(fields({ title: 'Party', date: '15 Oct 2026', startTime: 'noonish' })).startTime).toBe('Use a time such as 14:00, 14H or 2pm.');
    expect(fix.checkFields(fields({ title: 'Party', date: '15 Oct 2026', startTime: '14H', endTime: '25H' })).endTime).toBe('Use a time such as 17:00, 17H or 5pm.');
    expect(fix.checkFields(fields({ title: 'Party', timezone: 'Brussels' })).timezone).toBe('Use a time zone name such as Europe/Brussels.');
    expect(fix.checkFields(fields({ title: 'Party', startTime: '14H' })).date).toBe('Enter the date for these times.');
    expect(fix.checkFields(fields({ title: 'Party', date: '15 Oct 2026', endTime: '17H' })).startTime).toBe('Enter the start time too.');
  });

  it('builds the Atelier event from a range, printed times and the flyer zone', () => {
    const event = fix.applyFields(
      fields({ title: ' Atelier ', date: '15 Oct - 14 Dec 2026', startTime: '14H', endTime: '17H', timezone: 'Europe/Brussels', venue: 'Atelier, Brussels' }),
      { base: null, initial: EMPTY, colors: ['#111111'], timezone: 'America/New_York', id: 'f1' },
    );
    expect(event).toMatchObject({
      id: 'f1',
      title: 'Atelier',
      date: '2026-10-15T12:00:00.000Z',
      endDate: '2026-12-14T16:00:00.000Z',
      timezone: 'Europe/Brussels',
      location: 'Atelier, Brussels',
      colors: ['#111111'],
    });
    expect(event.when).toEqual({ date: '15 Oct - 14 Dec 2026', startTime: '14H', endTime: '17H', timezone: 'Europe/Brussels' });
  });

  it('keeps a date without a year as printed text, and fills placeholders for empty fields', () => {
    const event = fix.applyFields(fields({ title: 'Owambe', date: 'Every Friday' }), { base: null, initial: EMPTY, colors: [], timezone: 'UTC', id: 'f2' });
    expect(event.date).toBe('Every Friday');
    expect(event.endDate).toBeUndefined();
    expect(hasCalendarDate(event)).toBe(false);
    expect(event.location).toBe('Venue not on flyer');
    expect(event.venuePlusCode).toBeUndefined();
  });

  it('keeps the times, zone, pin and landmark of fields left unchanged', () => {
    const initial = fix.fieldsFromEvent(LAGOS_EVENT);
    const event = fix.applyFields(
      { ...initial, title: 'Tech Meetup Party' },
      { base: LAGOS_EVENT, initial, colors: [], timezone: 'America/New_York', id: 'ignored' },
    );
    expect(event).toEqual({ ...LAGOS_EVENT, title: 'Tech Meetup Party' });
  });

  it('drops the old pin when the venue changes, and works out the times again when a time changes', () => {
    const initial = fix.fieldsFromEvent(LAGOS_EVENT);
    const event = fix.applyFields(
      { ...initial, endTime: '21:00', venue: 'Freedom Park' },
      { base: LAGOS_EVENT, initial, colors: [], timezone: 'America/New_York', id: 'ignored' },
    );
    expect(event.date).toBe('2026-12-20T17:00:00.000Z'); // 18:00 Lagos
    expect(event.endDate).toBe('2026-12-20T20:00:00.000Z'); // 21:00 Lagos
    expect(event.timezone).toBe('Africa/Lagos'); // the event's zone, not this device's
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
  const fieldButtons = () => buttons(c(), /^Edit (event title|date|start time|end time|time zone|venue):/).map(b => b.getAttribute('aria-label'));
  const poster = () => text(c().querySelector('.poster')!);
  const tab = (label: string) => Array.from(c().querySelectorAll('.tab')).find(t => text(t).endsWith(label))!;

  async function scan() {
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, photo());
    await waitFor(() => expect(c().textContent).toMatch(/Check the event details/));
  }

  async function edit(label: string, value: string) {
    await click(button(c(), `Edit ${label.toLowerCase()}:`));
    await type(field(c(), label), value);
    await click(button(c(), /^Done$/));
  }

  it('offers Snap (rear camera) and Upload (file picker), both reading the photo the same way', async () => {
    const [snap, upload] = Array.from(c().querySelectorAll<HTMLInputElement>('input[type=file]'));
    expect(snap.getAttribute('capture')).toBe('environment');
    expect(upload.hasAttribute('capture')).toBe(false);
    const snapPicker = vi.spyOn(snap, 'click').mockImplementation(() => {});
    const uploadPicker = vi.spyOn(upload, 'click').mockImplementation(() => {});
    await click(button(c(), /^\W*Snap$/));
    expect([snapPicker.mock.calls.length, uploadPicker.mock.calls.length]).toEqual([1, 0]);
    await click(button(c(), /^\W*Upload$/));
    expect([snapPicker.mock.calls.length, uploadPicker.mock.calls.length]).toEqual([1, 1]);

    readPhoto.mockResolvedValueOnce(flyer({ title: 'Atelier Nite', date: '15 Oct 2026', startTime: '14H', endTime: null, timezone: 'Europe/Brussels', venue: 'Atelier' }));
    await pickFile(upload, photo());
    await waitFor(() => expect(c().textContent).toMatch(/Check the event details/));
    expect(fieldButtons()[0]).toBe('Edit event title: Atelier Nite');
  });

  it('opens after a scan with every detail, and saving builds the event page and calendar times', async () => {
    readPhoto.mockResolvedValueOnce(flyer({
      title: 'Atelier Nite', date: '15 Oct - 14 Dec 2026', startTime: '14H', endTime: '17H', timezone: 'Europe/Brussels', venue: 'Atelier',
    }));
    await scan();

    expect(fieldButtons()).toEqual([
      'Edit event title: Atelier Nite',
      'Edit date: 15 Oct - 14 Dec 2026',
      'Edit start time: 14H',
      'Edit end time: 17H',
      'Edit time zone: Brussels time (Europe/Brussels)',
      'Edit venue: Atelier',
    ]);
    expect(c().textContent).toContain('Calendar date');
    expect(c().textContent).toContain('The calendar file starts Thu, Oct 15, 2026, 2:00 PM and ends Mon, Dec 14, 2026, 5:00 PM, Brussels time (Europe/Brussels).');
    expect(buttons(c(), 'View the event page')).toHaveLength(0); // not built until saved

    await edit('Event title', 'Atelier Night');
    await edit('Venue', 'Atelier, Rue Haute 1, Brussels');
    await click(button(c(), 'Save event page'));

    expect(poster()).toContain('Atelier Night');
    expect(poster()).toContain('Thu, Oct 15, 2026 to Mon, Dec 14, 2026');
    expect(poster()).toContain('2:00 PM to 5:00 PM · Europe/Brussels');
    expect(poster()).toContain('Atelier, Rue Haute 1, Brussels');
    expect(c().textContent).toContain('The calendar file starts Thu, Oct 15, 2026, 2:00 PM and ends Mon, Dec 14, 2026, 5:00 PM');
  });

  it('says when it cannot place a date on a calendar, and when the time defaults to midnight', async () => {
    readPhoto.mockResolvedValueOnce(flyer({ title: 'Owambe', date: 'Sat 20 Dec' }));
    await scan();
    expect(c().textContent).toContain('Kept as printed text');
    expect(c().textContent).toContain('This date is kept as printed text, so there is no calendar file.');
    await edit('Date', '20 Dec 2026');
    expect(c().textContent).toContain('The flyer gives no time, so it starts at midnight');
    await edit('Start time', '7pm');
    expect(c().textContent).toContain('starts Sun, Dec 20, 2026, 7:00 PM');
    expect(c().textContent).toContain('The flyer gives no end time, so it runs 2 hours.');
  });

  it('refuses an unreadable time and opens that field', async () => {
    readPhoto.mockResolvedValueOnce(flyer({ title: 'Owambe', date: '20 Dec 2026' }));
    await scan();
    await click(button(c(), 'Edit start time:'));
    await type(field(c(), 'Start time'), 'after lunch');
    await click(button(c(), /^Done$/));
    expect(c().textContent).toContain('Use a time such as 14:00, 14H or 2pm.');
    await click(button(c(), 'Save event page'));
    expect(field(c(), 'Start time').value).toBe('after lunch');
    expect(c().querySelector('.poster')).toBeNull();
  });

  it('opens empty when the vision router fails, so the details can be typed in', async () => {
    readPhoto.mockRejectedValueOnce(new vision.VisionError('All vision providers unavailable. Use local Tap-to-Fix.'));
    await scan();

    expect(c().textContent).toContain('All vision providers unavailable. Use local Tap-to-Fix. Type the title, date and venue in below from the photo.');
    expect(fieldButtons()).toEqual([
      'Edit event title: empty', 'Edit date: empty', 'Edit start time: empty', 'Edit end time: empty',
      `Edit time zone: Your time zone, ${Intl.DateTimeFormat().resolvedOptions().timeZone}`, 'Edit venue: empty',
    ]);
    // Colours are read on the device, so the flyer's palette still applies.
    expect(c().textContent).toContain('2 colours packed');

    // The title is required: saving without it opens the title box.
    await click(button(c(), 'Save event page'));
    expect(c().textContent).toContain('Enter the event title.');
    await type(field(c(), 'Event title'), 'Owambe');
    await click(button(c(), /^Done$/));
    await edit('Date', 'Every Friday');
    await click(button(c(), 'Save event page'));

    expect(poster()).toContain('Owambe');
    expect(poster()).toContain('Every Friday');
    expect(poster()).toContain('Venue not on flyer');
    expect(c().textContent).toContain('The date "Every Friday" is kept as printed text, so there is no calendar file.');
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

    await click(button(c(), 'Edit event details'));
    expect(fieldButtons()[0]).toBe('Edit event title: Tech Meetup Celebration');
    expect(fieldButtons()[5]).toBe('Edit venue: Co-Creation Hub, Lagos');

    await edit('Event title', 'Tech Meetup Year-End');
    await click(button(c(), 'Save event page'));
    expect(poster()).toContain('Tech Meetup Year-End');
    expect(poster()).toContain('Near Eko Hotel & Suites');
    expect(c().textContent).toContain('6FR5CHXQ+M2');

    await click(button(c(), 'Edit event details'));
    await edit('Venue', 'Freedom Park, Lagos');
    await click(button(c(), 'Save event page'));
    expect(poster()).toContain('Freedom Park, Lagos');
    expect(c().textContent).not.toContain('6FR5CHXQ+M2');
  });

  it('keeps the event page when changes are discarded', async () => {
    readPhoto.mockResolvedValueOnce(flyer({ title: 'Owambe' }));
    await scan();
    await click(button(c(), 'Save event page'));
    await click(button(c(), 'Edit event details'));
    await edit('Event title', 'Something else');
    await click(button(c(), 'Discard changes'));
    await click(tab('Flyer'));
    expect(poster()).toContain('Owambe');
  });
});
