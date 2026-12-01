/**
 * Tap-to-Fix for SnapFlyer: the organiser checks the title, date, start and end time, time zone and
 * venue the vision router read, or types them in when it failed, before the event page is built.
 */

import type { EventData, WhenFields } from '../types.js';
import type { VisionResponse } from './vision.js';
import { applyWhen, whenFromReply } from './scan.js';
import { parseTime, parseTimeRange, resolveWhen, validZone, whenFieldsFromEvent, type ResolvedWhen } from './when.js';

export interface EventFields extends WhenFields {
  title: string;
  venue: string;
}

export type FieldName = keyof EventFields;

const PLUS_CODE = /[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,3}/i;

/** Text the scan puts in an event when the flyer did not show a field. */
const PLACEHOLDERS = {
  title: 'Untitled event',
  date: 'Date not on flyer',
  venue: 'Venue not on flyer',
};

const WHEN_FIELDS = ['date', 'startTime', 'endTime', 'timezone'] as const;

/** The fields as the worker read them; anything it missed is empty. */
export function fieldsFromReply(reply: VisionResponse): EventFields {
  return { title: reply.event?.title ?? '', ...whenFromReply(reply), venue: reply.event?.venue ?? '' };
}

/** The fields of an existing event, for editing it again: what was printed or typed last time. */
export function fieldsFromEvent(event: EventData): EventFields {
  const blank = (value: string, placeholder: string) => (value === placeholder ? '' : value);
  const when = whenFieldsFromEvent(event);
  return {
    title: blank(event.title, PLACEHOLDERS.title),
    ...when,
    date: blank(when.date, PLACEHOLDERS.date),
    venue: blank(event.location, PLACEHOLDERS.venue),
  };
}

/**
 * Problems that stop saving. The title is required. A time or zone, when given, must be readable,
 * so a typo never silently falls back to midnight or to this device's zone.
 */
export function checkFields(fields: EventFields): Partial<Record<FieldName, string>> {
  const errors: Partial<Record<FieldName, string>> = {};
  if (!fields.title.trim()) errors.title = 'Enter the event title.';
  if (fields.startTime.trim() && !parseTimeRange(fields.startTime)) errors.startTime = 'Use a time such as 14:00, 14H or 2pm.';
  if (fields.endTime.trim() && !parseTime(fields.endTime)) errors.endTime = 'Use a time such as 17:00, 17H or 5pm.';
  if (fields.timezone.trim() && !validZone(fields.timezone)) errors.timezone = 'Use a time zone name such as Europe/Brussels.';
  if ((fields.startTime.trim() || fields.endTime.trim()) && !fields.date.trim()) errors.date = 'Enter the date for these times.';
  if (fields.endTime.trim() && !fields.startTime.trim()) errors.startTime = 'Enter the start time too.';
  return errors;
}

/** How the typed date and times will be used: calendar times, or printed text only (null). */
export function previewWhen(fields: EventFields, fallbackZone: string): ResolvedWhen | null {
  return fields.date.trim() ? resolveWhen(fields, fallbackZone) : null;
}

/**
 * Builds the event page from the corrected fields.
 *
 * With no `base` (a new scan) every field comes from `fields`. When editing an existing event,
 * fields left as they started keep what the event already had. If the date, times or zone
 * changed, the start and end are worked out again from all four. A changed venue takes its plus
 * code only from the new text, so a stale pin never points at the wrong place.
 */
export function applyFields(
  fields: EventFields,
  context: { base: EventData | null; initial: EventFields; colors: string[]; timezone: string; id: string },
): EventData {
  const { base, initial } = context;
  const title = fields.title.trim();
  const venue = fields.venue.trim();
  const when: WhenFields = {
    date: fields.date.trim(),
    startTime: fields.startTime.trim(),
    endTime: fields.endTime.trim(),
    timezone: validZone(fields.timezone) ?? '',
  };

  const event: EventData = base
    ? { ...base }
    : { id: context.id, title, date: '', timezone: context.timezone, location: '', landmark: '', description: '', colors: context.colors };
  event.title = title || PLACEHOLDERS.title;

  const whenChanged = WHEN_FIELDS.some(k => fields[k].trim() !== initial[k].trim());
  if (!base || whenChanged) {
    const applied = applyWhen(when, context.timezone);
    event.date = applied.date;
    event.timezone = applied.timezone;
    event.when = applied.when;
    if (applied.endDate) event.endDate = applied.endDate;
    else delete event.endDate;
  }

  if (!base || venue !== initial.venue.trim()) {
    event.location = venue || PLACEHOLDERS.venue;
    event.venuePlusCode = venue.match(PLUS_CODE)?.[0]?.toUpperCase();
    delete event.venueCoords;
    event.landmark = '';
  }
  return event;
}
