/**
 * Tap-to-Fix for SnapFlyer: the organiser checks the title, date and venue the vision router
 * read, or types them in when it failed, before the event page is built.
 */

import type { EventData } from '../types.js';
import type { VisionResponse } from './vision.js';
import { printedDateToIso } from './scan.js';

export interface EventFields {
  title: string;
  date: string;
  venue: string;
}

export type FieldName = keyof EventFields;

const PLUS_CODE = /[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,3}/i;

/** Text the scan puts in an event when the flyer did not show a field. */
const PLACEHOLDERS: Record<FieldName, string> = {
  title: 'Untitled event',
  date: 'Date not on flyer',
  venue: 'Venue not on flyer',
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December'];

/** The fields as the worker read them; anything it missed is empty. */
export function fieldsFromReply(reply: VisionResponse): EventFields {
  return { title: reply.event?.title ?? '', date: reply.event?.date ?? '', venue: reply.event?.venue ?? '' };
}

/**
 * The fields of an existing event, for editing it again. A calendar date is written in this
 * device's time, as "December 20, 2026 18:00", which reads back as the same moment.
 */
export function fieldsFromEvent(event: EventData): EventFields {
  const blank = (value: string, field: FieldName) => (value === PLACEHOLDERS[field] ? '' : value);
  const date = new Date(event.date);
  return {
    title: blank(event.title, 'title'),
    date: Number.isNaN(date.getTime()) ? blank(event.date, 'date') : formatLocalDate(date),
    venue: blank(event.location, 'venue'),
  };
}

export function formatLocalDate(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} ${hh}:${mm}`;
}

/** The title is the only required field; a flyer may leave out the date or venue. */
export function checkFields(fields: EventFields): Partial<Record<FieldName, string>> {
  return fields.title.trim() ? {} : { title: 'Enter the event title.' };
}

/**
 * How a typed date will be used: as a calendar time (for .ics and the timezone check) when it
 * names a year and the browser can read it, otherwise kept as printed text.
 */
export function describeDate(text: string): { calendar: boolean; iso: string | null } {
  const iso = text.trim() ? printedDateToIso(text.trim()) : null;
  return { calendar: iso !== null, iso };
}

/**
 * Builds the event page from the corrected fields.
 *
 * With no `base` (a new scan) every field comes from `fields`. When editing an existing event,
 * a field left as it started keeps what the event already had: an unchanged date keeps its time
 * zone, and an unchanged venue keeps its plus code, coordinates and landmark. A changed date is
 * read in this device's time zone, the same as a scanned one. A changed venue takes its plus
 * code only from the new text, so a stale pin never points at the wrong place.
 */
export function applyFields(
  fields: EventFields,
  context: { base: EventData | null; initial: EventFields; colors: string[]; timezone: string; id: string },
): EventData {
  const { base, initial } = context;
  const title = fields.title.trim();
  const date = fields.date.trim();
  const venue = fields.venue.trim();

  const event: EventData = base
    ? { ...base }
    : { id: context.id, title, date: '', timezone: context.timezone, location: '', landmark: '', description: '', colors: context.colors };
  event.title = title || PLACEHOLDERS.title;

  if (!base || date !== initial.date.trim()) {
    event.date = date ? printedDateToIso(date) ?? date : PLACEHOLDERS.date;
    event.timezone = context.timezone;
    delete event.endDate;
  }

  if (!base || venue !== initial.venue.trim()) {
    event.location = venue || PLACEHOLDERS.venue;
    event.venuePlusCode = venue.match(PLUS_CODE)?.[0]?.toUpperCase();
    delete event.venueCoords;
    event.landmark = '';
  }
  return event;
}
