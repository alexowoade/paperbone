/**
 * Sharing an event: the event link (viewer origin, data in the #e= fragment), the RSVP message for
 * WhatsApp, the maps search link, and keeping the saved event in the studio's localStorage, with an
 * unsaved scan kept apart as a draft.
 *
 *   https://snapflyer-view.pages.dev/#e=<lz-string URI-safe compression of the event JSON>
 *
 * The data sits in the fragment, so it is never sent to a server, and the viewer is a separate origin
 * from the studio, so an untrusted link cannot reach the studio's storage or gate keys.
 */

import LZString from 'lz-string';
import type { EventData, ThemeData, WhenFields } from '../types.js';
import type { EventFields } from './tap-to-fix.js';
import { describeEventTime, validZone } from './when.js';

export const VIEW_ORIGIN = 'https://snapflyer-view.pages.dev';
const VIEW_HOST = new URL(VIEW_ORIGIN).hostname;
const FRAGMENT = '#e=';
const VERSION = 1;

// Limits for reading an untrusted link or a stored event.
const MAX_FRAGMENT_CHARS = 8000;
const MAX_JSON_CHARS = 20000;
const MAX_TEXT = 300;
const MAX_LONG_TEXT = 2000;
const HEX = /^#[0-9a-f]{6}$/i;
const PLUS_CODE = /^[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,3}$/i;

export interface SharedEvent {
  event: EventData;
  theme: ThemeData | null;
}

// ============================================================================
// Encoding
// ============================================================================

/** The event as compact JSON, with only the fields a guest needs. */
function pack(event: EventData, theme: ThemeData | null): Record<string, unknown> {
  const o: Record<string, unknown> = { v: VERSION, i: event.id, t: event.title, d: event.date, z: event.timezone, l: event.location };
  if (event.endDate) o.e = event.endDate;
  if (event.when) o.w = [event.when.date, event.when.startTime, event.when.endTime, event.when.timezone];
  if (event.venuePlusCode) o.p = event.venuePlusCode;
  if (event.venueCoords) o.g = [event.venueCoords.lat, event.venueCoords.lng];
  if (event.landmark) o.k = event.landmark;
  if (event.description) o.s = event.description;
  if (event.price !== undefined) o.$ = [event.price, event.currency ?? 'USD'];
  if (theme) o.c = [theme.background, theme.foreground, ...theme.colors];
  return o;
}

const str = (v: unknown, max = MAX_TEXT): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const isoOrText = (v: unknown): string | null => str(v);

/** Checks every field of an untrusted packed event; null when anything is out of shape. */
function unpack(o: Record<string, unknown>): SharedEvent | null {
  if (o.v !== VERSION) return null;
  const id = str(o.i, 100);
  const title = str(o.t);
  const date = isoOrText(o.d);
  const location = str(o.l);
  const timezone = validZone(str(o.z) ?? '');
  if (!id || !title?.trim() || !date || location === null || !timezone) return null;

  const event: EventData = { id, title, date, timezone, location, landmark: '', description: '', colors: [] };

  if (o.e !== undefined) {
    const end = str(o.e, 40);
    if (!end || Number.isNaN(new Date(end).getTime())) return null;
    event.endDate = end;
  }
  if (o.w !== undefined) {
    if (!Array.isArray(o.w) || o.w.length !== 4 || !o.w.every(x => typeof x === 'string' && x.length <= MAX_TEXT)) return null;
    const [d, s, e, z] = o.w as string[];
    const when: WhenFields = { date: d, startTime: s, endTime: e, timezone: z };
    event.when = when;
  }
  if (o.p !== undefined) {
    if (typeof o.p !== 'string' || !PLUS_CODE.test(o.p)) return null;
    event.venuePlusCode = o.p.toUpperCase();
  }
  if (o.g !== undefined) {
    const g = o.g;
    if (!Array.isArray(g) || g.length !== 2 || !g.every(n => typeof n === 'number' && Number.isFinite(n))) return null;
    if (Math.abs(g[0]) > 90 || Math.abs(g[1]) > 180) return null;
    event.venueCoords = { lat: g[0], lng: g[1] };
  }
  if (o.k !== undefined) { const k = str(o.k); if (k === null) return null; event.landmark = k; }
  if (o.s !== undefined) { const s = str(o.s, MAX_LONG_TEXT); if (s === null) return null; event.description = s; }
  if (o.$ !== undefined) {
    const p = o.$;
    if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== 'number' || !Number.isFinite(p[0]) || p[0] < 0
        || typeof p[1] !== 'string' || !/^[A-Z]{3}$/.test(p[1])) return null;
    event.price = p[0];
    event.currency = p[1];
  }

  let theme: ThemeData | null = null;
  if (o.c !== undefined) {
    const c = o.c;
    if (!Array.isArray(c) || c.length < 2 || c.length > 12 || !c.every(x => typeof x === 'string' && HEX.test(x))) return null;
    theme = { background: c[0], foreground: c[1], colors: c.slice(2) };
    event.colors = theme.colors;
  }
  return { event, theme };
}

function decodeJson(json: string | null): Record<string, unknown> | null {
  if (!json || json.length > MAX_JSON_CHARS) return null;
  try {
    const data: unknown = JSON.parse(json);
    return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// ============================================================================
// Event links
// ============================================================================

/** The viewer link for an event. */
export function eventLink(event: EventData, theme: ThemeData | null): string {
  return `${VIEW_ORIGIN}/${FRAGMENT}${LZString.compressToEncodedURIComponent(JSON.stringify(pack(event, theme)))}`;
}

/** Reads an event from a URL fragment (location.hash); null for anything that is not a well-formed event. */
export function parseEventLink(hash: string): SharedEvent | null {
  if (!hash.startsWith(FRAGMENT) || hash.length > MAX_FRAGMENT_CHARS) return null;
  let json: string | null;
  try {
    json = LZString.decompressFromEncodedURIComponent(hash.slice(FRAGMENT.length));
  } catch {
    return null;
  }
  const o = decodeJson(json);
  return o ? unpack(o) : null;
}

/**
 * Whether this page is a guest's event page rather than the studio: always on the viewer origin
 * (including its preview deployments), and on a local dev server when an event link is opened.
 */
export function isViewerPage(location: Pick<Location, 'hostname' | 'hash'>): boolean {
  const host = location.hostname;
  if (host === VIEW_HOST || host.endsWith(`.${VIEW_HOST}`)) return true;
  const local = host === 'localhost' || host === '127.0.0.1';
  return local && location.hash.startsWith(FRAGMENT);
}

// ============================================================================
// Guest actions
// ============================================================================

/** Google Maps search for the venue as printed. No geocoding: Google resolves the text itself. */
export function mapsSearchUrl(event: Pick<EventData, 'location' | 'venuePlusCode'>): string {
  const query = event.venuePlusCode && !event.location.includes(event.venuePlusCode)
    ? `${event.venuePlusCode} ${event.location}`
    : event.location;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** True when the venue text is a real venue, not the placeholder for a flyer that gave none. */
export function hasVenue(event: Pick<EventData, 'location'>): boolean {
  return Boolean(event.location.trim()) && event.location !== 'Venue not on flyer';
}

/**
 * The RSVP message: title, date and time, venue and event link, plus the guest's name and party size
 * when given. With no number in the link, WhatsApp asks which chat to send it to.
 */
export function rsvpMessage(event: EventData, link: string, guest?: { name: string; count: number }): string {
  const when = describeEventTime(event);
  const lines = [
    `RSVP: ${event.title}`,
    `When: ${[when.day, when.time].filter(Boolean).join(', ')}${when.time && when.time !== 'Time not on flyer' ? ` (${event.timezone})` : ''}`,
    `Where: ${event.location}`,
  ];
  if (guest?.name.trim()) lines.push(`Name: ${guest.name.trim()}${guest.count > 1 ? `, ${guest.count} guests` : ''}`);
  else if (guest && guest.count > 1) lines.push(`Guests: ${guest.count}`);
  lines.push(link);
  return lines.join('\n');
}

export function rsvpWhatsAppUrl(event: EventData, link: string, guest?: { name: string; count: number }): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(rsvpMessage(event, link, guest))}`;
}

// ============================================================================
// The saved event (studio only)
// ============================================================================

export const STORAGE_KEY = 'snapflyer.savedEvent';

/** Saves the event and its theme, so a reload of the studio restores the event page. */
export function saveEvent(event: EventData, theme: ThemeData | null, storage: Storage = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(pack(event, theme)));
  } catch (err) {
    // Storage full or blocked (private mode): the event still works for this session.
    console.error('Could not save the event on this device:', err);
  }
}

export function loadEvent(storage: Storage = localStorage): SharedEvent | null {
  try {
    const o = decodeJson(storage.getItem(STORAGE_KEY));
    return o ? unpack(o) : null;
  } catch {
    return null;
  }
}

export function clearSavedEvent(storage: Storage = localStorage): void {
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

// ============================================================================
// The scan draft (studio only): what the worker read, kept until saved or discarded
// ============================================================================

export const DRAFT_KEY = 'snapflyer.draft';
const DRAFT_FIELDS = ['title', 'date', 'startTime', 'endTime', 'timezone', 'venue'] as const;

/**
 * A scan the organiser has not saved yet: the fields as the worker read them (a plus code stays in
 * the venue text, where the event page picks it up on save) and the colours read from the photo.
 */
export interface ScanDraft {
  fields: EventFields;
  theme: ThemeData | null;
}

/** Keeps the scan so a reload can reopen Tap-to-Fix. A scan that read nothing is not worth keeping. */
export function saveDraft(draft: ScanDraft, storage: Storage = localStorage): void {
  if (DRAFT_FIELDS.every(k => !draft.fields[k].trim())) {
    clearDraft(storage);
    return;
  }
  try {
    const o: Record<string, unknown> = { v: VERSION };
    for (const k of DRAFT_FIELDS) o[k] = draft.fields[k];
    if (draft.theme) o.c = [draft.theme.background, draft.theme.foreground, ...draft.theme.colors];
    storage.setItem(DRAFT_KEY, JSON.stringify(o));
  } catch (err) {
    console.error('Could not keep the scan on this device:', err);
  }
}

/** The kept scan, or null when there is none. A damaged draft is dropped whole, never part-restored. */
export function loadDraft(storage: Storage = localStorage): ScanDraft | null {
  let raw: string | null;
  try {
    raw = storage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  const draft = readDraft(decodeJson(raw));
  if (!draft) clearDraft(storage);
  return draft;
}

function readDraft(o: Record<string, unknown> | null): ScanDraft | null {
  if (!o || o.v !== VERSION) return null;
  const fields = {} as EventFields;
  for (const k of DRAFT_FIELDS) {
    const value = str(o[k]);
    if (value === null) return null;
    fields[k] = value;
  }
  if (DRAFT_FIELDS.every(k => !fields[k].trim())) return null;
  let theme: ThemeData | null = null;
  if (o.c !== undefined) {
    const c = o.c;
    if (!Array.isArray(c) || c.length < 2 || c.length > 12 || !c.every(x => typeof x === 'string' && HEX.test(x))) return null;
    theme = { background: c[0], foreground: c[1], colors: c.slice(2) };
  }
  return { fields, theme };
}

export function clearDraft(storage: Storage = localStorage): void {
  try {
    storage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
}
