/**
 * Keeping and sharing a checked schedule.
 *
 * Only the medicines as printed (name, strength, dose, frequency, instructions, duration) and the first
 * day are kept: no photo, no patient or prescriber details, and no dose times. Times are always worked
 * out again by the tested rules in schedule.ts, on this device and in the viewer. Before the user
 * confirms them, the medicines as read are kept apart as a draft (`snapdose.draft`), with the same fields.
 *
 * Share link: https://snapdose-view.pages.dev/#d=<lz-string URI-safe compression of the JSON>
 * The schedule sits in the fragment, so it is never sent to a server, and the viewer is a separate,
 * read-only origin that stores nothing.
 */

import LZString from 'lz-string';
import type { Medication } from './schedule.js';

export const VIEW_ORIGIN = 'https://snapdose-view.pages.dev';
const VIEW_HOST = new URL(VIEW_ORIGIN).hostname;
const FRAGMENT = '#d=';
const VERSION = 1;
export const STORAGE_KEY = 'snapdose.schedule';

const MAX_MEDS = 30;
const MAX_FIELD = 200;
const MAX_FRAGMENT_CHARS = 8000;
const MAX_JSON_CHARS = 20000;

export interface SavedSchedule {
  meds: Medication[];
  /** First day, YYYY-MM-DD. */
  start: string;
}

type Row = [string, string, string, string, string, string];

const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

function pack(s: SavedSchedule): string {
  const rows: Row[] = s.meds.map(m => [m.name, m.strength, m.dose, m.frequency, m.instructions, m.duration]);
  return JSON.stringify({ v: VERSION, s: s.start, m: rows });
}

/** Checks every field of an untrusted packed schedule; null when anything is out of shape. */
function unpack(json: string | null, idPrefix: string): SavedSchedule | null {
  if (!json || json.length > MAX_JSON_CHARS) return null;
  let o: Record<string, unknown>;
  try {
    const data: unknown = JSON.parse(json);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    o = data as Record<string, unknown>;
  } catch {
    return null;
  }
  if (o.v !== VERSION || !isDate(o.s)) return null;
  const meds = readRows(o.m, idPrefix);
  return meds ? { meds, start: o.s } : null;
}

/** Medicine rows as packed: 1 to MAX_MEDS rows of six short strings, each with a name. Null otherwise. */
function readRows(m: unknown, idPrefix: string): Medication[] | null {
  if (!Array.isArray(m) || m.length === 0 || m.length > MAX_MEDS) return null;
  const meds: Medication[] = [];
  for (const [i, row] of m.entries()) {
    if (!Array.isArray(row) || row.length !== 6 || !row.every(f => typeof f === 'string' && f.length <= MAX_FIELD)) return null;
    const [name, strength, dose, frequency, instructions, duration] = row as Row;
    if (!name.trim()) return null;
    meds.push({ id: `${idPrefix}-${i}`, name, strength, dose, frequency, instructions, duration });
  }
  return meds;
}

// ============================================================================
// Share link
// ============================================================================

export function scheduleLink(s: SavedSchedule): string {
  return `${VIEW_ORIGIN}/${FRAGMENT}${LZString.compressToEncodedURIComponent(pack(s))}`;
}

export function parseScheduleLink(hash: string): SavedSchedule | null {
  if (!hash.startsWith(FRAGMENT) || hash.length > MAX_FRAGMENT_CHARS) return null;
  try {
    return unpack(LZString.decompressFromEncodedURIComponent(hash.slice(FRAGMENT.length)), 'shared');
  } catch {
    return null;
  }
}

/** wa.me with only the link and a plain label; WhatsApp asks which chat to send it to. */
export function whatsAppShareUrl(link: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`Medication schedule (check with the pharmacist): ${link}`)}`;
}

/**
 * Whether this page is the read-only shared schedule: always on the viewer origin (including its
 * preview deployments), and on a local dev server when a schedule link is opened.
 */
export function isViewerPage(location: Pick<Location, 'hostname' | 'hash'>): boolean {
  const host = location.hostname;
  if (host === VIEW_HOST || host.endsWith(`.${VIEW_HOST}`)) return true;
  return (host === 'localhost' || host === '127.0.0.1') && location.hash.startsWith(FRAGMENT);
}

// ============================================================================
// On this device (studio only)
// ============================================================================

export function saveSchedule(s: SavedSchedule, storage: Storage = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, pack(s));
  } catch (err) {
    // Storage full or blocked (private mode): the schedule still works for this session.
    console.error('Could not save the schedule on this device:', err);
  }
}

export function loadSchedule(storage: Storage = localStorage): SavedSchedule | null {
  try {
    return unpack(storage.getItem(STORAGE_KEY), 'saved');
  } catch {
    return null;
  }
}

export function clearSchedule(storage: Storage = localStorage): void {
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

// ============================================================================
// The scan draft (studio only): the medicines as read, before the user confirms them
// ============================================================================

export const DRAFT_KEY = 'snapdose.draft';

/**
 * Keeps the medicines as the worker read them, so a reload reopens the check screen instead of
 * losing the scan. Same fields as the saved schedule, without a first day. A scan with no medicines
 * is not kept.
 */
export function saveDraft(meds: Medication[], storage: Storage = localStorage): void {
  if (meds.length === 0) {
    clearDraft(storage);
    return;
  }
  try {
    const rows: Row[] = meds.map(m => [m.name, m.strength, m.dose, m.frequency, m.instructions, m.duration]);
    storage.setItem(DRAFT_KEY, JSON.stringify({ v: VERSION, m: rows }));
  } catch (err) {
    console.error('Could not keep the scan on this device:', err);
  }
}

/** The kept medicines, or null when there are none. A damaged draft is dropped whole, never part-restored. */
export function loadDraft(storage: Storage = localStorage): Medication[] | null {
  let raw: string | null;
  try {
    raw = storage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let meds: Medication[] | null = null;
  if (raw.length <= MAX_JSON_CHARS) {
    try {
      const o: unknown = JSON.parse(raw);
      if (o && typeof o === 'object' && !Array.isArray(o) && (o as Record<string, unknown>).v === VERSION) {
        meds = readRows((o as Record<string, unknown>).m, 'draft');
      }
    } catch {
      meds = null;
    }
  }
  if (!meds) clearDraft(storage);
  return meds;
}

export function clearDraft(storage: Storage = localStorage): void {
  try {
    storage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
}
