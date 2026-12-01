import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import LZString from 'lz-string';
import * as share from './utils/share.js';
import * as vision from './utils/vision.js';
import * as ics from './utils/ics.js';
import { resolveWhen } from './utils/when.js';
import App from './App.tsx';
import { EventViewer } from './EventViewer.tsx';
import { render, button, click, type, field, pickFile, waitFor, text, type Rendered } from '../../../test/react-dom.js';
import type { EventData, ThemeData } from './types.js';
import type { VisionResponse } from './utils/vision.js';

vi.mock('./utils/vision.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/vision.js')>();
  return { ...actual, readPhoto: vi.fn() };
});
vi.mock('./utils/theme.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/theme.js')>();
  return { ...actual, extractThemeFromFile: vi.fn(async () => THEME) };
});

const THEME: ThemeData = { colors: ['#1d4ed8', '#facc15'], background: '#0b1026', foreground: '#f8fafc' };
const WHEN = { date: '15 Oct - 14 Dec 2026', startTime: '14H', endTime: '17H', timezone: 'Europe/Brussels' };
const r = resolveWhen(WHEN, 'UTC')!;
const ATELIER: EventData = {
  id: 'flyer-1', title: 'Atelier Ouvert', date: r.start, endDate: r.end, timezone: r.timezone, when: WHEN,
  location: 'Atelier, Rue Haute 1, Brussels', landmark: '', description: '', colors: THEME.colors,
};

function repack(link: string, edit: (o: Record<string, unknown>) => unknown): string {
  const o = JSON.parse(LZString.decompressFromEncodedURIComponent(new URL(link).hash.slice(3))!);
  return '#e=' + LZString.compressToEncodedURIComponent(JSON.stringify(edit(o)));
}

// ============================================================================
// Link format, guest actions, storage
// ============================================================================

describe('event links', () => {
  it('put the event in the #e= fragment of the viewer origin and read it back', () => {
    const link = share.eventLink(ATELIER, THEME);
    expect(link.startsWith('https://snapflyer-view.pages.dev/#e=')).toBe(true);
    expect(new URL(link).search).toBe(''); // nothing in ?query, so nothing reaches a server
    expect(link).toMatch(/^[A-Za-z0-9:/.#=+$-]+$/);
    expect(share.parseEventLink(new URL(link).hash)).toEqual({ event: ATELIER, theme: THEME });
  });

  it('reject anything that is not a well-formed event', () => {
    const link = share.eventLink(ATELIER, THEME);
    const bad = [
      '', '#s=abc', '?e=abc', '#e=', '#e=garbage', '#e=' + 'A'.repeat(9000),
      repack(link, o => ({ ...o, v: 2 })),
      repack(link, o => ({ ...o, t: '' })),
      repack(link, o => ({ ...o, z: 'Brussels' })),
      repack(link, o => ({ ...o, e: 'not a date' })),
      repack(link, o => ({ ...o, g: [91, 0] })),
      repack(link, o => ({ ...o, p: 'NOTAPLUS+CODE' })),
      repack(link, o => ({ ...o, c: ['red', 'blue'] })),
      repack(link, o => ({ ...o, w: ['a', 'b'] })),
      repack(link, o => ({ ...o, t: 'x'.repeat(301) })),
    ];
    for (const hash of bad) expect(share.parseEventLink(hash), hash.slice(0, 30)).toBeNull();
  });

  it('show the guest page only on the viewer origin, or on a dev server opening a link', () => {
    expect(share.isViewerPage({ hostname: 'snapflyer-view.pages.dev', hash: '' })).toBe(true);
    expect(share.isViewerPage({ hostname: 'abc123.snapflyer-view.pages.dev', hash: '' })).toBe(true);
    expect(share.isViewerPage({ hostname: 'snapflyer-studio.pages.dev', hash: '#e=x' })).toBe(false);
    expect(share.isViewerPage({ hostname: 'evil-snapflyer-view.pages.dev', hash: '#e=x' })).toBe(false);
    expect(share.isViewerPage({ hostname: 'localhost', hash: '#e=x' })).toBe(true);
    expect(share.isViewerPage({ hostname: 'localhost', hash: '' })).toBe(false);
  });
});

describe('guest actions', () => {
  it('Open in Maps searches Google Maps for the venue text', () => {
    expect(share.mapsSearchUrl(ATELIER)).toBe('https://www.google.com/maps/search/?api=1&query=Atelier%2C%20Rue%20Haute%201%2C%20Brussels');
    expect(share.mapsSearchUrl({ location: 'Hall B', venuePlusCode: '6FR5CHXQ+M2' })).toBe(
      'https://www.google.com/maps/search/?api=1&query=6FR5CHXQ%2BM2%20Hall%20B');
    expect(share.hasVenue({ location: 'Venue not on flyer' })).toBe(false);
  });

  it('RSVP opens api.whatsapp.com/send with title, date, venue and link, and no number', () => {
    const link = share.eventLink(ATELIER, THEME);
    const url = new URL(share.rsvpWhatsAppUrl(ATELIER, link));
    expect(url.origin + url.pathname).toBe('https://api.whatsapp.com/send');
    expect([...url.searchParams.keys()]).toEqual(['text']);
    expect(url.searchParams.get('text')).toBe([
      'RSVP: Atelier Ouvert',
      'When: Thu, Oct 15, 2026 to Mon, Dec 14, 2026, 2:00 PM to 5:00 PM (Europe/Brussels)',
      'Where: Atelier, Rue Haute 1, Brussels',
      link,
    ].join('\n'));
    expect(share.rsvpMessage(ATELIER, link, { name: ' Ada ', count: 3 })).toContain('Name: Ada, 3 guests');
  });
});

describe('the saved event', () => {
  it('round-trips through localStorage, and ignores a damaged entry', () => {
    share.saveEvent(ATELIER, THEME);
    expect(share.loadEvent()).toEqual({ event: ATELIER, theme: THEME });
    localStorage.setItem(share.STORAGE_KEY, '{"v":1,"t":');
    expect(share.loadEvent()).toBeNull();
  });
});

// ============================================================================
// Calendar file for the Atelier flyer
// ============================================================================

describe('calendar file', () => {
  it('uses the first date and start time as DTSTART and the last date and end time as DTEND', () => {
    const file = ics.generateEventICS(ATELIER).replace(/\r\n /g, '');
    expect(file).toContain('DTSTART:20261015T120000Z'); // 14:00 Brussels (CEST)
    expect(file).toContain('DTEND:20261214T160000Z'); // 17:00 Brussels (CET)
  });
});

// ============================================================================
// Studio and viewer, driven through the UI
// ============================================================================

function reply(): VisionResponse {
  return {
    type: 'event-flyer', confidence: 0.9, currency: null, items: [],
    event: { title: 'Atelier Ouvert', date: '15 Oct - 14 Dec 2026', startTime: '14H', endTime: '17H', timezone: 'Europe/Brussels', venue: 'Atelier, Rue Haute 1, Brussels' },
    metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  };
}

describe('SnapFlyer studio and viewer', () => {
  let app: Rendered | null = null;
  const readPhoto = vi.mocked(vision.readPhoto);
  const writeText = vi.fn<(t: string) => Promise<void>>();

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    writeText.mockResolvedValue(undefined);
  });
  afterEach(() => {
    app?.unmount();
    app = null;
    readPhoto.mockReset();
    vi.restoreAllMocks();
    window.location.hash = '';
  });

  const c = () => app!.container;
  const anchor = (label: string) => Array.from(c().querySelectorAll('a')).find(a => text(a).includes(label));

  async function scanAndSave() {
    app = await render(App);
    readPhoto.mockResolvedValueOnce(reply());
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([1])], 'f.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check the event details'));
    await click(button(c(), 'Save event page'));
  }

  it('saves the event so a reload restores the event page, and shares a viewer link that opens it', async () => {
    await scanAndSave();
    const link = c().querySelector<HTMLInputElement>('#event-link')!.value;
    expect(link.startsWith('https://snapflyer-view.pages.dev/#e=')).toBe(true);

    await click(button(c(), /^Copy$/));
    expect(writeText).toHaveBeenCalledWith(link);
    expect(c().textContent).toContain('Link copied.');

    expect(anchor('Open in Maps')!.href).toBe(share.mapsSearchUrl({ location: 'Atelier, Rue Haute 1, Brussels' }));
    expect(new URL(anchor('RSVP on WhatsApp')!.href).searchParams.get('text')).toContain(link);
    expect(c().textContent).toContain('The calendar file starts Thu, Oct 15, 2026, 2:00 PM and ends Mon, Dec 14, 2026, 5:00 PM');

    // Reload: a fresh app restores the saved event on the event page.
    app!.unmount();
    app = await render(App);
    expect(text(c().querySelector('.poster')!)).toContain('Atelier Ouvert');
    expect(text(c().querySelector('.poster')!)).toContain('2:00 PM to 5:00 PM · Europe/Brussels');
    expect(c().querySelector<HTMLInputElement>('#event-link')!.value).toBe(link);
    app!.unmount();

    // A guest opens the link in a fresh tab: the viewer shows the event, read-only.
    localStorage.clear();
    window.location.hash = new URL(link).hash;
    app = await render(EventViewer);
    const poster = text(c().querySelector('.poster')!);
    expect(poster).toContain('Atelier Ouvert');
    expect(poster).toContain('Thu, Oct 15, 2026 to Mon, Dec 14, 2026');
    expect(poster).toContain('2:00 PM to 5:00 PM · Europe/Brussels');
    expect(anchor('Open in Maps')).toBeDefined();
    expect(new URL(anchor('RSVP on WhatsApp')!.href).searchParams.get('text')).toContain(link);
    expect(c().textContent).toContain('Download .ics');
    expect(c().textContent).not.toContain('Edit event details');
    expect(c().querySelector('#event-link')).toBeNull();
    expect(c().querySelector('input[type=file]')).toBeNull();
    expect(localStorage.getItem(share.STORAGE_KEY)).toBeNull(); // the viewer stores nothing
  });

  it('RSVP tab carries the guest name and party size', async () => {
    await scanAndSave();
    await click(Array.from(c().querySelectorAll('.tab')).find(t => text(t).endsWith('RSVP'))!);
    await type(field(c(), 'Guest name'), 'Ada');
    await type(field(c(), 'Guests'), '2');
    const message = new URL(anchor('RSVP on WhatsApp')!.href).searchParams.get('text')!;
    expect(message).toContain('RSVP: Atelier Ouvert');
    expect(message).toContain('Name: Ada, 2 guests');
  });

  it('viewer explains a damaged link and an empty page', async () => {
    window.location.hash = '#e=broken';
    app = await render(EventViewer);
    expect(c().textContent).toContain('This event link is damaged');
    app.unmount();
    window.location.hash = '';
    app = await render(EventViewer);
    expect(c().textContent).toContain('Open an event link from the organiser');
  });

  it('viewer shows text from the link as text, never as markup', async () => {
    window.location.hash = new URL(share.eventLink({ ...ATELIER, title: '<img src=x onerror=alert(1)>' }, null)).hash;
    app = await render(EventViewer);
    expect(c().querySelector('.poster img')).toBeNull();
    expect(c().textContent).toContain('<img src=x onerror=alert(1)>');
  });
});
