/**
 * Event dates and times as printed on a flyer, turned into calendar times in the event's own time zone.
 *
 * Reads single dates and ranges ("15 Oct - 14 Dec 2026", "20th - 22nd December 2026", "15-17 Oct 2026",
 * "Oct 15 - Dec 14, 2026", "2026-10-15", "05.28.2023") with English, French, Dutch, German, Spanish and
 * Italian month names, and times such as "14H", "14h30", "14:00", "2pm" and "19.30". The first date is
 * the start and the last date is the end. When no time is printed at all, the event starts at midnight
 * and lasts 2 hours.
 *
 * No regex lookbehind: SnapFlyer supports iOS 14, and Safari before 16.4 cannot parse it.
 */

import type { EventData, WhenFields } from '../types.js';

export type { WhenFields };

export interface CalendarDay {
  year: number;
  month: number; // 1-12
  day: number;
}

export interface ClockTime {
  hour: number;
  minute: number;
}

export interface ResolvedWhen {
  /** ISO instants. */
  start: string;
  end: string;
  firstDay: CalendarDay;
  lastDay: CalendarDay;
  startTime: ClockTime | null;
  endTime: ClockTime | null;
  timezone: string;
}

/** Length of an event with no printed end time. */
export const DEFAULT_DURATION_MINUTES = 120;

// ============================================================================
// Time zones
// ============================================================================

/** The canonical IANA zone name, or null when `zone` is not a zone this browser knows. */
export function validZone(zone: string | null | undefined): string | null {
  const z = zone?.trim();
  if (!z || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(z)) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: z }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** Offset of `zone` from UTC at the instant `utcMs`, in milliseconds. */
function zoneOffsetMs(utcMs: number, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find(p => p.type === type)!.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** The UTC instant of a wall-clock time in `zone`. Daylight-saving changes are handled. */
export function zonedTimeToUtc(day: CalendarDay, time: ClockTime, zone: string): Date {
  const wall = Date.UTC(day.year, day.month - 1, day.day, time.hour, time.minute);
  const first = wall - zoneOffsetMs(wall, zone);
  return new Date(wall - zoneOffsetMs(first, zone)); // second pass: the offset at the real instant
}

// ============================================================================
// Times
// ============================================================================

const MERIDIEM = '(am|pm|a\\.m\\.|p\\.m\\.)';
// In date text a time needs h, H or : (14H, 14h30, 14:00) or am/pm (2pm). "19.30" is only read in a
// time field, because in date text it could be part of a date such as 05.28.2023.
const TIME_IN_TEXT = new RegExp(
  `(^|[^\\d.:/])(\\d{1,2})(?:\\s*[:hH]\\s*(\\d{2})?(?![a-gi-zA-GI-Z])\\s*${MERIDIEM}?|\\s*${MERIDIEM})(?![\\d/])`,
  'gi',
);
const TIME_FIELD = new RegExp(`^(\\d{1,2})(?:\\s*[:hH.]\\s*(\\d{2})?)?\\s*(?:${MERIDIEM}|h)?$`, 'i');

function toClock(hourText: string, minuteText: string | undefined, meridiem: string | undefined): ClockTime | null {
  let hour = Number(hourText);
  const minute = minuteText ? Number(minuteText) : 0;
  const m = meridiem?.toLowerCase().replace(/\./g, '');
  if (m === 'am' || m === 'pm') {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (m === 'pm' ? 12 : 0);
  }
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

/** Reads one time typed in a time field: "14H", "14h30", "14:00", "2pm", "19.30", "19". */
export function parseTime(text: string): ClockTime | null {
  const m = text.trim().replace(/\s+/g, ' ').match(TIME_FIELD);
  return m ? toClock(m[1], m[2], m[3]) : null;
}

/** Reads a time field that may hold a range: "14H-17H", "2pm to 5pm", "2-5pm". */
export function parseTimeRange(text: string): [ClockTime, ClockTime | null] | null {
  const single = parseTime(text);
  if (single) return [single, null];
  const parts = text.trim().split(/\s*(?:-|–|—|\bto\b|à|\btot\b|\bbis\b)\s*/i).filter(Boolean);
  if (parts.length !== 2) return null;
  const end = parseTime(parts[1]);
  // "2-5pm": the start borrows the end's am/pm.
  const meridiem = parts[1].match(/(am|pm)/i)?.[1];
  const start = !/(am|pm)/i.test(parts[0]) && meridiem ? parseTime(`${parts[0]}${meridiem}`) : parseTime(parts[0]);
  return start && end ? [start, end] : null;
}

/** Times printed inside the date text, e.g. "Sat 17 Oct 2026 14H-17H", and the text without them. */
function takeTimes(text: string): { rest: string; times: ClockTime[] } {
  const times: ClockTime[] = [];
  const rest = text.replace(TIME_IN_TEXT, (match, prefix: string, h: string, mm?: string, m1?: string, m2?: string) => {
    const clock = toClock(h, mm, m1 ?? m2);
    if (!clock) return match;
    times.push(clock);
    return `${prefix} `;
  });
  // Drop separators the times leave behind: "17 Oct 2026  - " or "17 Oct 2026, from  to ".
  return { rest: rest.replace(/(\s*(?:[-–—,]|\bfrom\b|\bto\b|\bde\b|\bà\b|\bvan\b|\btot\b))+\s*$/i, ''), times };
}

// ============================================================================
// Dates
// ============================================================================

const MONTH_NAMES: string[][] = [
  ['january', 'janvier', 'januari', 'januar', 'enero', 'gennaio'],
  ['february', 'fevrier', 'februari', 'februar', 'febrero', 'febbraio'],
  ['march', 'mars', 'maart', 'marz', 'maerz', 'marzo'],
  ['april', 'avril', 'abril', 'aprile'],
  ['may', 'mai', 'mei', 'mayo', 'maggio'],
  ['june', 'juin', 'juni', 'junio', 'giugno'],
  ['july', 'juillet', 'juli', 'julio', 'luglio'],
  ['august', 'aout', 'augustus', 'agosto'],
  ['september', 'septembre', 'septiembre', 'settembre'],
  ['october', 'octobre', 'oktober', 'octubre', 'ottobre'],
  ['november', 'novembre', 'noviembre'],
  ['december', 'decembre', 'dezember', 'diciembre', 'dicembre'],
];

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Month (1-12) for a month name, or an abbreviation of at least 3 letters that fits only one month. */
function monthOf(token: string): number | null {
  const t = fold(token).replace(/\.$/, '');
  if (t.length < 3 || !/^[a-z]+$/.test(t)) return null;
  const hits = new Set<number>();
  MONTH_NAMES.forEach((names, i) => { if (names.some(n => n.startsWith(t))) hits.add(i + 1); });
  return hits.size === 1 ? [...hits][0] : null;
}

interface DateParts {
  day?: number;
  lastDay?: number;
  month?: number;
  year?: number;
}

/** One side of a range: "15 Oct", "Monday 14 December 2026", "15/10/2026", "15, 16 & 17 Oct". */
function parseSide(text: string, zone: string): DateParts | null {
  const tokens = text.split(/[\s,&+]+/).filter(Boolean);
  const month = tokens.map(monthOf).find((m): m is number => m !== null);

  const numeric = text.match(/(?:^|\D)(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}|\d{2}))?(?!\d)/);
  if (month === undefined && numeric) {
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    // Day first unless that cannot be, or the event is in the Americas, where month first is usual.
    const monthFirst = a > 12 ? false : b > 12 ? true : zone.startsWith('America/');
    const parts: DateParts = monthFirst ? { month: a, day: b } : { day: a, month: b };
    if (numeric[3]) parts.year = numeric[3].length === 2 ? 2000 + Number(numeric[3]) : Number(numeric[3]);
    return parts;
  }

  const parts: DateParts = { month };
  const days: number[] = [];
  for (const token of tokens) {
    const year = token.match(/^((?:19|20)\d{2})\.?$/);
    if (year) { parts.year = Number(year[1]); continue; }
    const day = token.match(/^(\d{1,2})(?:st|nd|rd|th|er|e|eme|de|ste|\.)?$/i);
    if (day && Number(day[1]) >= 1 && Number(day[1]) <= 31) days.push(Number(day[1]));
  }
  if (days.length) {
    parts.day = days[0];
    if (days.length > 1) parts.lastDay = days[days.length - 1];
  }
  return parts.day !== undefined || parts.month !== undefined || parts.year !== undefined ? parts : null;
}

function toDay(p: DateParts, day = p.day): CalendarDay | null {
  if (!p.year || !p.month || !day) return null;
  const d = new Date(Date.UTC(p.year, p.month - 1, day));
  return d.getUTCMonth() === p.month - 1 && d.getUTCDate() === day ? { year: p.year, month: p.month, day } : null;
}

const dayValue = (d: CalendarDay) => Date.UTC(d.year, d.month - 1, d.day);

/** Splits a range on its separator: " - ", "–", " to ", " au ", "15-17", "Oct-Dec". */
function splitRange(text: string): string[] {
  const SEP = '\u0000';
  const marked = text
    .replace(/\s+(?:to|au|tot|bis|until|till|through|thru|al|-)\s+/gi, SEP)
    .replace(/\s*[–—]\s*/g, SEP)
    // A hyphen between day numbers ("15-17 Oct", "20th-22nd"), but not inside 15-10-2026.
    .replace(/(\d(?:st|nd|rd|th)?)\s*-\s*(\d{1,2}(?:st|nd|rd|th)?)(?=[\s,]|$)/gi, `$1${SEP}$2`)
    // A hyphen between a word and a number: "Oct-15", "15-Dec".
    .replace(/([a-z.])\s*-\s*(\d)/gi, `$1${SEP}$2`)
    .replace(/(\d(?:st|nd|rd|th)?)\s*-\s*([a-z])/gi, `$1${SEP}$2`);
  return marked.split(SEP).filter(s => s.trim());
}

/**
 * The first and last calendar day in the date text, or null when it does not name a full date with a
 * year. A single date gives the same first and last day.
 */
export function parseDateText(text: string, zone: string): { first: CalendarDay; last: CalendarDay } | null {
  const iso = [...text.matchAll(/(?:^|\D)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)];
  if (iso.length) {
    const days = iso.map(m => toDay({ year: +m[1], month: +m[2], day: +m[3] }));
    if (days.some(d => !d)) return null;
    const first = days[0]!;
    const last = days[days.length - 1]!;
    return dayValue(last) < dayValue(first) ? null : { first, last };
  }

  const sides = splitRange(text);
  if (sides.length === 0 || sides.length > 2) return null;
  const left = parseSide(sides[0], zone);
  if (!left) return null;

  if (sides.length === 1) {
    const first = toDay(left);
    const last = left.lastDay !== undefined ? toDay(left, left.lastDay) : first;
    return first && last && dayValue(last) >= dayValue(first) ? { first, last } : null;
  }

  const right = parseSide(sides[1], zone);
  if (!right) return null;
  const leftHadYear = left.year !== undefined;
  left.year ??= right.year;
  right.year ??= left.year;
  left.month ??= right.month;
  right.month ??= left.month;
  // "28 Dec - 3 Jan 2027": a short range across New Year starts in the year before. A backwards range
  // spanning more than about 3 months ("14 Dec - 15 Oct 2026") is more likely a misread, so it stays invalid.
  if (!leftHadYear && left.year && left.month && right.month
      && (left.month > right.month || (left.month === right.month && (left.day ?? 1) > (right.day ?? 1)))
      && (right.month + 12 - left.month) % 12 <= 3) {
    left.year -= 1;
  }
  const first = toDay(left);
  const last = toDay(right);
  return first && last && dayValue(last) >= dayValue(first) ? { first, last } : null;
}

// ============================================================================
// Putting it together
// ============================================================================

const addMinutes = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000);
const MIDNIGHT: ClockTime = { hour: 0, minute: 0 };

/**
 * Resolves the printed date, times and zone into a start and end. Returns null when the date does not
 * name a calendar date with a year, so the caller keeps it as printed text.
 *
 * Start: the first date at the start time. End: the last date at the end time. With a start time but
 * no end time, the end is 2 hours after the start time on the last date. With no time at all, the
 * event starts at midnight on the first date and ends 2 hours after midnight on the last date.
 */
export function resolveWhen(fields: WhenFields, fallbackZone: string): ResolvedWhen | null {
  const timezone = validZone(fields.timezone) ?? validZone(fallbackZone) ?? 'UTC';
  const { rest, times: textTimes } = takeTimes(fields.date);
  const days = parseDateText(rest, timezone);
  if (!days) return null;

  // Times typed in the time fields win; otherwise use times printed inside the date text.
  const startRange = fields.startTime.trim() ? parseTimeRange(fields.startTime) : null;
  const startTime = startRange?.[0] ?? textTimes[0] ?? null;
  const endTime = (fields.endTime.trim() ? parseTime(fields.endTime) : null) ?? startRange?.[1] ?? textTimes[1] ?? null;

  const start = zonedTimeToUtc(days.first, startTime ?? MIDNIGHT, timezone);
  let end: Date;
  if (startTime && endTime) {
    end = zonedTimeToUtc(days.last, endTime, timezone);
    if (end.getTime() <= start.getTime()) end = addMinutes(end, 24 * 60); // "22H-02H" ends after midnight
  } else {
    end = addMinutes(zonedTimeToUtc(days.last, startTime ?? MIDNIGHT, timezone), DEFAULT_DURATION_MINUTES);
  }

  return {
    start: start.toISOString(),
    end: end.toISOString(),
    firstDay: days.first,
    lastDay: days.last,
    startTime,
    endTime: startTime ? endTime : null,
    timezone,
  };
}

// ============================================================================
// Showing it
// ============================================================================

const DAY: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' };
const SHORT_DAY: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' };
const TIME: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };

const inZone = (date: Date, zone: string, opts: Intl.DateTimeFormatOptions) => date.toLocaleString('en-US', { timeZone: zone, ...opts });
/** A calendar day as text; noon UTC keeps the weekday right in every zone. */
const dayText = (d: CalendarDay, opts: Intl.DateTimeFormatOptions) =>
  new Date(Date.UTC(d.year, d.month - 1, d.day, 12)).toLocaleString('en-US', { timeZone: 'UTC', ...opts });
const clockText = (t: ClockTime) =>
  new Date(Date.UTC(2000, 0, 1, t.hour, t.minute)).toLocaleString('en-US', { timeZone: 'UTC', ...TIME });

/** Short name of a zone for people: "Brussels time", "UTC". */
export function zoneLabel(zone: string): string {
  if (zone === 'UTC' || zone === 'Etc/UTC') return 'UTC';
  return `${zone.split('/').pop()!.replace(/_/g, ' ')} time`;
}

export interface EventTimeText {
  /** "Thursday, October 15, 2026", or "Thu, Oct 15, 2026 to Mon, Dec 14, 2026" for a range. */
  day: string;
  /** "2:00 PM to 5:00 PM", "2:00 PM", "Time not on flyer", or "" when there is no calendar date. */
  time: string;
  /** Which start and end the calendar file uses; null when the date is printed text only. */
  calendar: string | null;
}

/** Text for the event page, the RSVP message and the calendar note. */
export function describeEventTime(event: Pick<EventData, 'date' | 'endDate' | 'timezone' | 'when'>): EventTimeText {
  const start = new Date(event.date);
  if (Number.isNaN(start.getTime())) return { day: event.date, time: '', calendar: null };
  const zone = validZone(event.timezone) ?? 'UTC';
  const r = event.when ? resolveWhen(event.when, zone) : null;
  const endDate = event.endDate ? new Date(event.endDate) : null;
  const end = endDate && endDate > start ? endDate : addMinutes(start, DEFAULT_DURATION_MINUTES);

  // Events saved before printed fields were kept (and the demo) have a start time and maybe an end.
  const startTime = r ? r.startTime : null;
  const timed = r ? r.startTime !== null : true;
  const hasEnd = r ? r.endTime !== null : Boolean(endDate);
  const multiDay = r ? dayValue(r.lastDay) > dayValue(r.firstDay) : false;

  const day = multiDay ? `${dayText(r!.firstDay, SHORT_DAY)} to ${dayText(r!.lastDay, SHORT_DAY)}` : inZone(start, zone, DAY);
  let time = 'Time not on flyer';
  if (timed) {
    const from = startTime ? clockText(startTime) : inZone(start, zone, TIME);
    const to = r?.endTime ? clockText(r.endTime) : inZone(end, zone, TIME);
    time = hasEnd ? `${from} to ${to}` : from;
  }

  const at = (d: Date) => `${inZone(d, zone, SHORT_DAY)}, ${inZone(d, zone, TIME)}`;
  let calendar = `The calendar file starts ${at(start)} and ends ${at(end)}, ${zoneLabel(zone)} (${zone}).`;
  if (!timed) calendar += ` The flyer gives no time, so it starts at midnight and ends ${DEFAULT_DURATION_MINUTES / 60} hours later on the last day.`;
  else if (!hasEnd) calendar += ` The flyer gives no end time, so it runs ${DEFAULT_DURATION_MINUTES / 60} hours.`;
  return { day, time, calendar };
}

/** The printed fields of an event, for editing it again. Older events and the demo get them derived. */
export function whenFieldsFromEvent(event: Pick<EventData, 'date' | 'endDate' | 'timezone' | 'when'>): WhenFields {
  if (event.when) return event.when;
  const start = new Date(event.date);
  if (Number.isNaN(start.getTime())) return { date: event.date, startTime: '', endTime: '', timezone: event.timezone };
  const zone = validZone(event.timezone) ?? 'UTC';
  const clock = (d: Date) => inZone(d, zone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const end = event.endDate ? new Date(event.endDate) : null;
  return {
    date: inZone(start, zone, { month: 'long', day: 'numeric', year: 'numeric' }),
    startTime: clock(start),
    endTime: end && !Number.isNaN(end.getTime()) ? clock(end) : '',
    timezone: zone,
  };
}
