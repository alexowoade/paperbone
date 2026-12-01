/**
 * Turns medicines as printed on a prescription into a daily schedule.
 *
 * The vision worker only transcribes. All interpreting happens here, in plain rules that are tested
 * and shown to the user on each medicine card, so nothing about a dose is left to a model's guess.
 * Anything these rules cannot read is flagged for the pharmacist instead of being scheduled.
 */

export interface Medication {
  id: string;
  name: string;
  strength: string;
  dose: string;
  frequency: string;
  instructions: string;
  duration: string;
}

export interface Clock {
  hour: number;
  minute: number;
}

export type Frequency =
  | { kind: 'timed'; times: Clock[]; label: string }
  | { kind: 'as-needed'; minHours: number | null; maxPerDay: string | null; label: string }
  | { kind: 'unknown'; label: string };

export interface Duration {
  days: number;
  label: string;
}

/**
 * A schedule day runs from 5:00 AM to 4:59 AM the next morning, so a 2:00 AM dose (every 6 hours from
 * 8 AM) belongs to the day before. The schedule page and the reminders both use this boundary.
 */
export const DAY_STARTS_AT_HOUR = 5;

/** Default dose times, from FR-1.13. Before-meal doses are moved earlier (BEFORE_MEAL_MINUTES). */
const MORNING: Clock = { hour: 8, minute: 0 };
const NIGHT: Clock = { hour: 21, minute: 0 };
const BY_COUNT: Record<number, Clock[]> = {
  1: [MORNING],
  2: [MORNING, { hour: 20, minute: 0 }],
  3: [MORNING, { hour: 14, minute: 0 }, { hour: 20, minute: 0 }],
  4: [MORNING, { hour: 12, minute: 0 }, { hour: 16, minute: 0 }, { hour: 20, minute: 0 }],
};
const PATTERN_SLOTS: Record<number, Clock[]> = {
  3: [MORNING, { hour: 14, minute: 0 }, NIGHT],
  4: [MORNING, { hour: 12, minute: 0 }, { hour: 17, minute: 0 }, NIGHT],
};

export function clockText(c: Clock): string {
  const h = c.hour % 12 || 12;
  return `${h}:${String(c.minute).padStart(2, '0')} ${c.hour < 12 ? 'AM' : 'PM'}`;
}

const timesLabel = (times: Clock[]) => times.map(clockText).join(', ');

/**
 * A dose taken before breakfast or before food is put this many minutes before the meal-time default,
 * so it is not at the same minute as an after-food dose (Omeprazole at 7:30 AM, Amoxicillin at 8:00 AM).
 */
export const BEFORE_MEAL_MINUTES = 30;

/** "breakfast" when only the morning dose is before a meal, "food" when every dose is. */
function beforeMeal(all: string): 'breakfast' | 'food' | null {
  if (/\bbefore (?:food|meals?|eating)\b/.test(all)) return 'food';
  if (/\bbefore breakfast\b/.test(all)) return 'breakfast';
  return null;
}

function minutesEarlier(c: Clock, minutes: number): Clock {
  const m = (c.hour * 60 + c.minute - minutes + 24 * 60) % (24 * 60);
  return { hour: Math.floor(m / 60), minute: m % 60 };
}

/** A timed frequency, with before-breakfast or before-food doses moved BEFORE_MEAL_MINUTES earlier. */
function timed(prefix: string, defaults: Clock[], all: string): Frequency {
  const meal = beforeMeal(all);
  let moved = false;
  const times = defaults.map(t => {
    const shift = meal === 'food' || (meal === 'breakfast' && t.hour === MORNING.hour && t.minute === MORNING.minute);
    if (!shift) return t;
    moved = true;
    return minutesEarlier(t, BEFORE_MEAL_MINUTES);
  });
  const label = moved ? `${prefix}, before ${meal}: ${timesLabel(times)}` : `${prefix}: ${timesLabel(times)}`;
  return { kind: 'timed', times, label };
}

/** Lower case, dots and extra spaces removed: "T.D.S." -> "tds", "q.6.h" -> "q6h". */
function normalise(text: string): string {
  return text.toLowerCase().replace(/(\w)\.(?=\w)/g, '$1').replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
}

const WORD_NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

function countPerDay(t: string): number | null {
  // Most specific first: "twice daily" must not read as "daily".
  if (/\b(qds|qid|four times)\b/.test(t)) return 4;
  if (/\b(tds|tid|thrice|three times)\b/.test(t)) return 3;
  if (/\b(bd|bid|twice)\b/.test(t)) return 2;
  const m = t.match(/\b(\d|one|two|three|four|five|six)\s*(x|times)\s*(a|per|\/)?\s*(day|daily|d)\b/);
  if (m) return WORD_NUMBERS[m[1]] ?? Number(m[1]);
  if (/\b(od|qd|once|daily|every day|each day)\b/.test(t)) return 1;
  return null;
}

// "on" and "om" (omni nocte, omni mane) are left out: they are also ordinary words.
const atNight = (t: string) => /\b(nocte|qhs|at night|every night|bedtime|bed time|before bed|night)\b/.test(t);
const inMorning = (t: string) => /\b(mane|in the morning|every morning|morning)\b/.test(t);

/**
 * Reads how often to take a medicine. The words are read from the frequency, with the instructions
 * as a second source for timing words such as "at night".
 */
export function parseFrequency(frequency: string, instructions = ''): Frequency {
  const t = normalise(frequency);
  const all = normalise(`${frequency} ${instructions}`);
  if (!t) return { kind: 'unknown', label: 'No frequency. Check with your pharmacist.' };

  const every = t.match(/\b(?:every|q)\s*(\d{1,2})\s*(?:-\s*\d{1,2}\s*)?(?:hours?|hrs?|h)\b|\b(\d{1,2})\s*-?\s*hourly\b/);
  const hours = every ? Number(every[1] ?? every[2]) : null;

  // As needed wins wherever it is printed: models often move "when required" into the instructions,
  // and scheduling an as-needed medicine at fixed times would tell someone to take doses they do not need.
  if (/\b(prn|as needed|as required|when required|when needed|if needed|if required|sos)\b/.test(all)) {
    const max = all.match(/\b(?:max(?:imum)?|not more than|no more than|up to)\s*(?:of\s*)?(\d+\s*(?:tablets?|tabs?|capsules?|caps?|doses?|ml|puffs?|sachets?)?)\s*(?:in|per|a|each|every)\s*(24 ?hours?|24 ?hrs?|day|24h)/);
    const maxPerDay = max ? `${max[1].trim()} in 24 hours` : null;
    const label = [
      'As needed',
      hours ? `at least ${hours} hours apart` : null,
      maxPerDay ? `no more than ${maxPerDay}` : null,
    ].filter(Boolean).join(', ');
    return { kind: 'as-needed', minHours: hours, maxPerDay, label };
  }

  if (hours !== null) {
    if (hours < 2 || hours > 24) return { kind: 'unknown', label: `Every ${hours} hours is unusual. Check with your pharmacist.` };
    const times: Clock[] = [];
    for (let h = 8; h < 8 + 24; h += hours) times.push({ hour: h % 24, minute: 0 });
    return timed(`Every ${hours} hours`, times, all);
  }

  // Morning-noon-night patterns: 1-0-1, 1-1-1, ½-0-1, 1-0-0-1.
  const pattern = t.match(/^(?:.*\s)?([0-9½¼¾/]+)\s*-\s*([0-9½¼¾/]+)\s*-\s*([0-9½¼¾/]+)(?:\s*-\s*([0-9½¼¾/]+))?(?:\s.*)?$/);
  if (pattern) {
    const parts = pattern.slice(1).filter((p): p is string => p !== undefined);
    const slots = PATTERN_SLOTS[parts.length];
    const times = slots.filter((_, i) => parts[i] !== '0');
    if (times.length === 0) return { kind: 'unknown', label: `Pattern ${parts.join('-')} has no doses. Check with your pharmacist.` };
    return timed(`Pattern ${parts.join('-')}`, times, all);
  }

  const count = countPerDay(t);
  if (count === 1 || (count === null && (atNight(t) || inMorning(t)))) {
    const night = atNight(all) && !inMorning(t);
    return timed(`Once a day${night ? ' at night' : ''}`, [night ? NIGHT : MORNING], all);
  }
  if (count !== null && BY_COUNT[count]) {
    return timed(`${count} times a day`, BY_COUNT[count], all);
  }
  return { kind: 'unknown', label: `"${frequency.trim()}" could not be read. Check with your pharmacist.` };
}

/** Reads a duration: "7 days", "x 2 weeks", "for 1 month", "7/7", "2/52". Null when none is given or readable. */
export function parseDuration(text: string): Duration | null {
  const t = normalise(text);
  if (!t) return null;
  const slash = t.match(/\b(\d{1,3})\s*\/\s*(7|52|12)\b/);
  if (slash) {
    const n = Number(slash[1]);
    const days = slash[2] === '7' ? n : slash[2] === '52' ? n * 7 : n * 30;
    return { days, label: `${days} days` };
  }
  const m = t.match(/\b(\d{1,3}|one|two|three|four|five|six)\s*(days?|d|weeks?|wks?|w|months?|mths?)\b/);
  if (!m) return null;
  const n = WORD_NUMBERS[m[1]] ?? Number(m[1]);
  if (n <= 0) return null;
  const unit = m[2][0];
  const days = unit === 'w' ? n * 7 : unit === 'm' ? n * 30 : n;
  return { days, label: unit === 'm' ? `${days} days (about ${n} month${n === 1 ? '' : 's'})` : `${days} days` };
}

/** One line of the card: how the app read this medicine. */
export function describeMedication(med: Pick<Medication, 'frequency' | 'instructions' | 'duration'>): string {
  const freq = parseFrequency(med.frequency, med.instructions);
  const dur = parseDuration(med.duration);
  if (freq.kind === 'unknown') return freq.label;
  return dur ? `${freq.label}, for ${dur.label}` : freq.label;
}

// ============================================================================
// Schedule
// ============================================================================

export interface DoseLine {
  medId: string;
  name: string;
  strength: string;
  dose: string;
  instructions: string;
  /** Last day as YYYY-MM-DD, or null when no duration is given. */
  until: string | null;
}

export interface Schedule {
  slots: Array<{ time: Clock; doses: DoseLine[] }>;
  asNeeded: Array<DoseLine & { label: string }>;
  unclear: Array<{ medId: string; name: string; label: string }>;
}

/** The day `days - 1` after `start` (YYYY-MM-DD): a 7-day course starting today ends 6 days from now. */
export function lastDay(start: string, days: number): string {
  const [y, m, d] = start.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days - 1));
  return date.toISOString().slice(0, 10);
}

/** Builds the day's schedule from checked medicines, grouped by time of day. */
export function buildSchedule(meds: Medication[], start: string): Schedule {
  const byTime = new Map<number, { time: Clock; doses: DoseLine[] }>();
  const asNeeded: Schedule['asNeeded'] = [];
  const unclear: Schedule['unclear'] = [];

  for (const med of meds) {
    const freq = parseFrequency(med.frequency, med.instructions);
    const dur = parseDuration(med.duration);
    const line: DoseLine = {
      medId: med.id,
      name: med.name.trim(),
      strength: med.strength.trim(),
      dose: med.dose.trim(),
      instructions: med.instructions.trim(),
      until: dur ? lastDay(start, dur.days) : null,
    };
    if (freq.kind === 'unknown') {
      unclear.push({ medId: med.id, name: line.name, label: freq.label });
    } else if (freq.kind === 'as-needed') {
      asNeeded.push({ ...line, label: freq.label });
    } else {
      for (const time of freq.times) {
        const key = time.hour * 60 + time.minute;
        if (!byTime.has(key)) byTime.set(key, { time, doses: [] });
        byTime.get(key)!.doses.push(line);
      }
    }
  }

  // Night doses after midnight (every 6 hours from 8 AM gives 2 AM) come last, as the end of the day.
  const order = (c: Clock) => ((c.hour * 60 + c.minute) - DAY_STARTS_AT_HOUR * 60 + 24 * 60) % (24 * 60);
  const slots = [...byTime.values()].sort((a, b) => order(a.time) - order(b.time));
  return { slots, asNeeded, unclear };
}

/** "Morning", "Afternoon", "Evening" or "Night", for a slot heading. */
export function partOfDay(c: Clock): string {
  if (c.hour >= 5 && c.hour < 12) return 'Morning';
  if (c.hour >= 12 && c.hour < 17) return 'Afternoon';
  if (c.hour >= 17 && c.hour < 21) return 'Evening';
  return 'Night';
}
