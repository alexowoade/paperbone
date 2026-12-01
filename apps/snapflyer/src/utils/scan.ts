/**
 * Turns a vision router reply into a SnapFlyer event.
 */

import type { EventData } from '../types.js';
import type { VisionResponse } from './vision.js';

const PLUS_CODE = /[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,3}/i;

/**
 * The worker returns the date as printed. Use it as a calendar time only when the browser parses
 * it and it names a year; without one, Date guesses (often 2001), so keep the printed text instead.
 */
export function printedDateToIso(printed: string): string | null {
  if (!/\b\d{4}\b/.test(printed)) return null;
  const date = new Date(printed);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** True when the event date is a real calendar time, so .ics export and time zone checks can use it. */
export function hasCalendarDate(event: Pick<EventData, 'date'>): boolean {
  return !Number.isNaN(new Date(event.date).getTime());
}

/**
 * Builds the event from the flyer's title, date and venue, or returns null when the worker
 * read none of them. A printed date the browser cannot place is kept as text.
 */
export function toEventData(reply: VisionResponse, colors: string[], timezone: string, id: string): EventData | null {
  const ev = reply.event;
  if (!ev || (!ev.title && !ev.date && !ev.venue)) return null;

  const venue = ev.venue ?? '';
  return {
    id,
    title: ev.title ?? 'Untitled event',
    date: ev.date ? printedDateToIso(ev.date) ?? ev.date : 'Date not on flyer',
    timezone,
    location: venue || 'Venue not on flyer',
    venuePlusCode: venue.match(PLUS_CODE)?.[0]?.toUpperCase(),
    landmark: '',
    description: '',
    colors,
  };
}
