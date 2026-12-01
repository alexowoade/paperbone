/**
 * Turns a vision router reply into a SnapFlyer event.
 */

import type { EventData, WhenFields } from '../types.js';
import type { VisionResponse } from './vision.js';
import { resolveWhen, validZone } from './when.js';

const PLUS_CODE = /[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,3}/i;

/**
 * A printed date as a calendar time, read in this device's time zone, or null when it does not name a
 * year. Kept for callers that only have date text; events use resolveWhen, which also reads date
 * ranges, printed times and the event's own time zone.
 */
export function printedDateToIso(printed: string): string | null {
  return resolveWhen({ date: printed, startTime: '', endTime: '', timezone: '' }, Intl.DateTimeFormat().resolvedOptions().timeZone)?.start ?? null;
}

/** True when the event date is a real calendar time, so .ics export and time zone checks can use it. */
export function hasCalendarDate(event: Pick<EventData, 'date'>): boolean {
  return !Number.isNaN(new Date(event.date).getTime());
}

/** The date, times and zone from a reply, as printed. */
export function whenFromReply(reply: VisionResponse): WhenFields {
  const ev = reply.event;
  return {
    date: ev?.date ?? '',
    startTime: ev?.startTime ?? '',
    endTime: ev?.endTime ?? '',
    timezone: validZone(ev?.timezone) ?? '',
  };
}

/**
 * Start, end and zone for printed fields: calendar times when the date can be placed, otherwise the
 * printed text (or a placeholder) with no end. `fallbackZone` is used when the flyer gives no zone.
 */
export function applyWhen(when: WhenFields, fallbackZone: string): Pick<EventData, 'date' | 'endDate' | 'timezone' | 'when'> {
  const resolved = when.date.trim() ? resolveWhen(when, fallbackZone) : null;
  if (resolved) return { date: resolved.start, endDate: resolved.end, timezone: resolved.timezone, when };
  return {
    date: when.date.trim() || 'Date not on flyer',
    endDate: undefined,
    timezone: validZone(when.timezone) ?? fallbackZone,
    when,
  };
}

/**
 * Builds the event from the flyer's title, date, times, zone and venue, or returns null when the worker
 * read none of title, date and venue. A printed date that cannot be placed on a calendar is kept as text.
 */
export function toEventData(reply: VisionResponse, colors: string[], timezone: string, id: string): EventData | null {
  const ev = reply.event;
  if (!ev || (!ev.title && !ev.date && !ev.venue)) return null;

  const venue = ev.venue ?? '';
  return {
    id,
    title: ev.title ?? 'Untitled event',
    ...applyWhen(whenFromReply(reply), timezone),
    location: venue || 'Venue not on flyer',
    venuePlusCode: venue.match(PLUS_CODE)?.[0]?.toUpperCase(),
    landmark: '',
    description: '',
    colors,
  };
}
