import { describe, it, expect, vi, afterEach } from 'vitest';
import ICAL from 'ical.js';
import { planCalendar, calendarFile, calendarFileName, foldLine, escapeText, OPEN_ENDED_DAYS } from './utils/calendar.js';
import { buildSchedule, clockText, type Medication } from './utils/schedule.js';
import { dosesBetween } from './utils/reminders.js';
import * as share from './utils/share.js';
import App from './App.tsx';
import { ScheduleViewer } from './ScheduleViewer.tsx';
import { render, button, buttons, click, text, type Rendered } from '../../../test/react-dom.js';

const med = (id: string, name: string, strength: string, dose: string, frequency: string, instructions: string, duration: string): Medication =>
  ({ id, name, strength, dose, frequency, instructions, duration });
const SAMPLE = [
  med('a', 'Amoxicillin', '500 mg', '1 capsule', 'TDS', 'after food', '7 days'),
  med('p', 'Paracetamol', '500 mg', '2 tablets', 'every 6 hours', 'when required for pain, Max 8 tablets in 24 hours', ''),
  med('o', 'Omeprazole', '20 mg', '1 capsule', 'OD', 'before breakfast', '14 days'),
  med('c', 'Cetirizine', '10 mg', '1 tablet', 'nocte', '', '5 days'),
];
const NOW = new Date(Date.UTC(2026, 11, 1, 12, 0, 0));

/** Events read back with ical.js, an independent RFC 5545 parser. */
function readEvents(ics: string) {
  const vcal = new ICAL.Component(ICAL.parse(ics));
  return vcal.getAllSubcomponents('vevent').map(v => {
    const e = new ICAL.Event(v);
    const rule = v.getFirstPropertyValue('rrule') as ICAL.Recur | null;
    // Every occurrence of the series, expanded by the parser.
    const occurrences: string[] = [];
    const it = e.iterator();
    for (let t = it.next(); t && occurrences.length < 400; t = it.next()) occurrences.push(stamp(t));
    return {
      start: stamp(e.startDate),
      floating: e.startDate.zone?.tzid === 'floating',
      rrule: rule?.toString() ?? null,
      occurrences,
      summary: e.summary,
      description: e.description,
      uid: e.uid,
      minutes: e.duration.toSeconds() / 60,
      alarm: v.getFirstSubcomponent('valarm')?.getFirstPropertyValue('trigger')?.toString(),
    };
  });
}
function stamp(s: ICAL.Time): string {
  return `${s.year}-${String(s.month).padStart(2, '0')}-${String(s.day).padStart(2, '0')} ${String(s.hour).padStart(2, '0')}:${String(s.minute).padStart(2, '0')}`;
}
const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Every dose the in-app reminders would announce from the first day on, as "date time name". */
function reminderDoses(meds: Medication[], start: string, days: number) {
  const [y, m, d] = start.split('-').map(Number);
  return dosesBetween(meds, start, new Date(y, m - 1, d, 0, 0, 0, -1), new Date(y, m - 1, d + days, 5))
    .map(dose => `${local(dose.at)} ${dose.name}`).sort();
}

describe('planCalendar', () => {
  it('makes one daily series per medicine and dose time, with the course length as the count', () => {
    const plan = planCalendar(SAMPLE, '2026-12-02');
    expect(plan.series.map(s => `${clockText(s.time)} ${s.name} x${s.count}`)).toEqual([
      '7:30 AM Omeprazole x14',
      '8:00 AM Amoxicillin x7',
      '2:00 PM Amoxicillin x7',
      '8:00 PM Amoxicillin x7',
      '9:00 PM Cetirizine x5',
    ]);
    expect(plan.doseCount).toBe(40);
    expect(plan.leftOff).toEqual(['Paracetamol 500 mg']);
    expect(plan.openEnded).toEqual([]);
    expect([plan.firstDay, plan.lastDay]).toEqual(['2026-12-02', '2026-12-15']);
  });

  it('uses the schedule page times', () => {
    const plan = planCalendar(SAMPLE, '2026-12-02');
    const page = buildSchedule(SAMPLE, '2026-12-02').slots.flatMap(s => s.doses.map(d => `${clockText(s.time)} ${d.name}`));
    expect(plan.series.map(s => `${clockText(s.time)} ${s.name}`)).toEqual(page);
  });

  it('covers a medicine with no end date for 30 days, and says so', () => {
    const plan = planCalendar([med('m', 'Metformin', '500 mg', '1 tablet', 'BD', 'with food', '')], '2026-12-02');
    expect(plan.series.map(s => [clockText(s.time), s.count, s.openEnded])).toEqual([['8:00 AM', OPEN_ENDED_DAYS, true], ['8:00 PM', OPEN_ENDED_DAYS, true]]);
    expect(plan.doseCount).toBe(OPEN_ENDED_DAYS * 2);
    expect(plan.openEnded).toEqual(['Metformin 500 mg']);
    expect(plan.lastDay).toBe('2026-12-31');
  });

  it('never puts an as-needed or unreadable medicine on a fixed time, however it is written', () => {
    const plan = planCalendar([
      med('p1', 'Paracetamol', '500 mg', '2 tablets', 'QDS', 'when required', '5 days'),
      med('p2', 'Salbutamol', '100 mcg', '2 puffs', 'PRN', '', ''),
      med('x', 'Prednisolone', '5 mg', '6 tablets', 'as directed', '', '5 days'),
    ], '2026-12-02');
    expect(plan.series).toEqual([]);
    expect(plan.doseCount).toBe(0);
    expect(plan.leftOff).toEqual(['Paracetamol 500 mg', 'Salbutamol 100 mcg', 'Prednisolone']);
    expect(calendarFile(plan, NOW)).not.toContain('BEGIN:VEVENT');
  });

  it('starts a small-hours series on the morning after the first course day', () => {
    const plan = planCalendar([med('i', 'Ibuprofen', '200 mg', '1 tablet', '6 hourly', 'with food', '2 days')], '2026-12-02');
    expect(plan.series.map(s => `${local(s.first)} x${s.count}`)).toEqual([
      '2026-12-02 08:00 x2', '2026-12-02 14:00 x2', '2026-12-02 20:00 x2', '2026-12-03 02:00 x2',
    ]);
  });
});

describe('calendarFile', () => {
  const ics = calendarFile(planCalendar(SAMPLE, '2026-12-02'), NOW);

  it('reads back with an independent parser as floating-time daily series, each with an alert', () => {
    const events = readEvents(ics);
    expect(events.map(e => `${e.start} ${e.rrule} ${e.summary}`)).toEqual([
      '2026-12-02 07:30 FREQ=DAILY;COUNT=14 Omeprazole 20 mg: 1 capsule',
      '2026-12-02 08:00 FREQ=DAILY;COUNT=7 Amoxicillin 500 mg: 1 capsule',
      '2026-12-02 14:00 FREQ=DAILY;COUNT=7 Amoxicillin 500 mg: 1 capsule',
      '2026-12-02 20:00 FREQ=DAILY;COUNT=7 Amoxicillin 500 mg: 1 capsule',
      '2026-12-02 21:00 FREQ=DAILY;COUNT=5 Cetirizine 10 mg: 1 tablet',
    ]);
    for (const e of events) {
      expect(e.floating).toBe(true);
      expect(e.minutes).toBe(15);
      expect(e.alarm).toBe('PT0S');
    }
    expect(events[0].occurrences.at(-1)).toBe('2026-12-15 07:30');
    expect(events[1].occurrences.at(-1)).toBe('2026-12-08 08:00');
    expect(events[4].occurrences.at(-1)).toBe('2026-12-06 21:00');
    expect(new Set(events.map(e => e.uid)).size).toBe(5);
    expect(events[1].description).toBe(
      '1 capsule, after food\n8:00 AM dose. Check the label before you take it.\nEvery day for 7 days.\n' +
      'SnapDose is a reading aid, not medical advice. Check every medicine and dose against the label, and with your pharmacist or doctor.',
    );
    expect(ics).not.toContain('Paracetamol');
    expect(ics).not.toMatch(/DTSTART[^\r\n]*Z\r\n/);
    expect(ics).not.toContain('TZID');
  });

  it('expands to exactly the doses the in-app reminders announce, day by day', () => {
    const expanded = readEvents(ics).flatMap(e => e.occurrences.map(o => `${o} ${e.summary.split(' ')[0]}`)).sort();
    expect(expanded).toHaveLength(40);
    expect(expanded).toEqual(reminderDoses(SAMPLE, '2026-12-02', 14));

    const q6 = [med('i', 'Ibuprofen', '200 mg', '1 tablet', '6 hourly', 'with food', '2 days'), med('m', 'Metformin', '500 mg', '1 tablet', 'BD', 'with food', '')];
    const both = readEvents(calendarFile(planCalendar(q6, '2026-12-02'), NOW));
    const all = both.flatMap(e => e.occurrences.map(o => `${o} ${e.summary.split(' ')[0]}`)).sort();
    expect(all).toEqual(reminderDoses(q6, '2026-12-02', OPEN_ENDED_DAYS));
    expect(both.at(-1)!.occurrences).toEqual(['2026-12-03 02:00', '2026-12-04 02:00']);
    expect(both.find(e => e.summary.startsWith('Metformin'))!.description).toContain('Every day for the first 30 days. No end date is printed');
  });

  it('uses CRLF line endings, folds at 75 octets and has the calendar envelope', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Paperbone//SnapDose//EN\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(ics).toContain('DTSTAMP:20261201T120000Z');
    expect(ics).toContain('\r\nDTSTART:20261202T073000\r\nRRULE:FREQ=DAILY;COUNT=14\r\n');
  });

  it('keeps the same event ids for the same series, and apart from per-dose ids', () => {
    const again = calendarFile(planCalendar(SAMPLE, '2026-12-02'), new Date());
    expect(readEvents(again).map(e => e.uid)).toEqual(readEvents(ics).map(e => e.uid));
    expect(readEvents(ics)[1].uid).toBe('2026-12-02-0800-amoxicillin-500-mg-daily@snapdose.paperbone');
    const twice = readEvents(calendarFile(planCalendar([SAMPLE[0], { ...SAMPLE[0], id: 'b' }], '2026-12-02'), NOW));
    expect(new Set(twice.map(e => e.uid)).size).toBe(6);
  });

  it('names the file after the first day', () => {
    expect(calendarFileName('2026-12-02')).toBe('snapdose-schedule-2026-12-02.ics');
  });
});
describe('RFC 5545 text helpers', () => {
  it('escapes backslash, semicolon, comma and newline', () => {
    expect(escapeText('a\\b; c, d\ne')).toBe('a\\\\b\\; c\\, d\\ne');
  });

  it('folds by octets and never splits a multi-byte character', () => {
    const line = `DESCRIPTION:${'µg ₦ '.repeat(40)}`;
    const folded = foldLine(line);
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every(p => p.startsWith(' '))).toBe(true);
    expect(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join('')).toBe(line);
    expect(folded).not.toContain('\uFFFD');
    expect(foldLine('SHORT:line')).toBe('SHORT:line');
  });

  it('round-trips awkward medicine text through the parser', () => {
    const ics = calendarFile(planCalendar([med('x', 'Co-amoxiclav; 625', '500/125 mg', '1 tablet, crushed', 'BD', 'with food,\nnot milk', '1 day')], '2026-12-02'), NOW);
    const [e] = readEvents(ics);
    expect(e.summary).toBe('Co-amoxiclav; 625 500/125 mg: 1 tablet, crushed');
    expect(e.description.startsWith('1 tablet, crushed, with food,\nnot milk\n')).toBe(true);
  });
});

describe('Download calendar button', () => {
  let app: Rendered | null = null;
  afterEach(() => { app?.unmount(); app = null; vi.restoreAllMocks(); vi.unstubAllGlobals(); window.location.hash = ''; });
  const c = () => app!.container;

  it('downloads the calendar file from the schedule page', async () => {
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    let saved: Blob | null = null;
    const createObjectURL = vi.fn((blob: Blob) => { saved = blob; return 'blob:snapdose-test'; });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    let downloaded = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { downloaded = this.download; });

    app = await render(App);
    const card = () => text(c().querySelector('#calendar-heading')!.closest('section')!);
    expect(card()).toContain('40 doses from Dec 2, 2026 to Dec 15, 2026, as 5 daily repeating events, one for each medicine and dose time');
    expect(card()).toContain('Not in the calendar, because they have no fixed time: Paracetamol 500 mg.');
    await click(button(c(), 'Download calendar'));
    expect(downloaded).toBe('snapdose-schedule-2026-12-02.ics');
    expect(saved!.type).toBe('text/calendar;charset=utf-8');
    const contents = await new Promise<string>(resolve => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.readAsText(saved!); });
    expect(readEvents(contents).map(e => e.rrule)).toEqual(['FREQ=DAILY;COUNT=14', 'FREQ=DAILY;COUNT=7', 'FREQ=DAILY;COUNT=7', 'FREQ=DAILY;COUNT=7', 'FREQ=DAILY;COUNT=5']);
  });

  it('is not on the read-only viewer', async () => {
    window.location.hash = new URL(share.scheduleLink({ meds: SAMPLE, start: '2026-12-02' })).hash;
    app = await render(ScheduleViewer);
    expect(c().querySelector('.slot')).not.toBeNull();
    expect(buttons(c(), 'Download calendar')).toHaveLength(0);
  });
});
