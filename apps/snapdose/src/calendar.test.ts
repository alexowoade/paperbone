import { describe, it, expect, vi, afterEach } from 'vitest';
import ICAL from 'ical.js';
import { planCalendar, calendarFile, calendarFileName, foldLine, escapeText, OPEN_ENDED_DAYS } from './utils/calendar.js';
import { buildSchedule, clockText, type Medication } from './utils/schedule.js';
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
    const s = e.startDate;
    return {
      start: `${s.year}-${String(s.month).padStart(2, '0')}-${String(s.day).padStart(2, '0')} ${String(s.hour).padStart(2, '0')}:${String(s.minute).padStart(2, '0')}`,
      floating: s.zone?.tzid === 'floating',
      summary: e.summary,
      description: e.description,
      uid: e.uid,
      minutes: e.duration.toSeconds() / 60,
      alarm: v.getFirstSubcomponent('valarm')?.getFirstPropertyValue('trigger')?.toString(),
    };
  });
}

describe('planCalendar', () => {
  it('puts every timed dose of the sample on the calendar, course by course, and leaves out as needed', () => {
    const plan = planCalendar(SAMPLE, '2026-12-02');
    const count = (name: string) => plan.doses.filter(d => d.name === name).length;
    expect(count('Amoxicillin')).toBe(7 * 3);
    expect(count('Omeprazole')).toBe(14);
    expect(count('Cetirizine')).toBe(5);
    expect(count('Paracetamol')).toBe(0);
    expect(plan.doses).toHaveLength(40);
    expect(plan.leftOff).toEqual(['Paracetamol 500 mg']);
    expect(plan.openEnded).toEqual([]);
    expect([plan.firstDay, plan.lastDay]).toEqual(['2026-12-02', '2026-12-15']);
  });

  it('uses the schedule page times on every day', () => {
    const plan = planCalendar(SAMPLE, '2026-12-02');
    const page = new Set(buildSchedule(SAMPLE, '2026-12-02').slots.flatMap(s => s.doses.map(d => `${clockText(s.time)} ${d.name}`)));
    for (const dose of plan.doses) expect(page.has(`${clockText(dose.time)} ${dose.name}`)).toBe(true);
  });

  it('starts and ends each course on its own first and last day', () => {
    const plan = planCalendar(SAMPLE, '2026-12-02');
    const days = (name: string) => [...new Set(plan.doses.filter(d => d.name === name).map(d => d.courseDay))];
    expect(days('Amoxicillin')).toEqual(['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08']);
    expect(days('Cetirizine').at(-1)).toBe('2026-12-06');
    expect(days('Omeprazole').at(-1)).toBe('2026-12-15');
  });

  it('covers a medicine with no end date for 30 days, and says so', () => {
    const plan = planCalendar([med('m', 'Metformin', '500 mg', '1 tablet', 'BD', 'with food', '')], '2026-12-02');
    expect(plan.doses).toHaveLength(OPEN_ENDED_DAYS * 2);
    expect(plan.openEnded).toEqual(['Metformin 500 mg']);
    expect(plan.lastDay).toBe('2026-12-31');
  });

  it('never puts an as-needed or unreadable medicine on a fixed time, however it is written', () => {
    const plan = planCalendar([
      med('p1', 'Paracetamol', '500 mg', '2 tablets', 'QDS', 'when required', '5 days'),
      med('p2', 'Salbutamol', '100 mcg', '2 puffs', 'PRN', '', ''),
      med('x', 'Prednisolone', '5 mg', '6 tablets', 'as directed', '', '5 days'),
    ], '2026-12-02');
    expect(plan.doses).toEqual([]);
    expect(plan.leftOff).toEqual(['Paracetamol 500 mg', 'Salbutamol 100 mcg', 'Prednisolone']);
    expect(calendarFile(plan, NOW)).not.toContain('BEGIN:VEVENT');
  });

  it('puts a small-hours dose on the morning after its course day, and ends after the last course day', () => {
    const plan = planCalendar([med('i', 'Ibuprofen', '200 mg', '1 tablet', '6 hourly', 'with food', '2 days')], '2026-12-02');
    expect(plan.doses.map(d => `${d.at.getDate()} ${clockText(d.time)}`)).toEqual([
      '2 8:00 AM', '2 2:00 PM', '2 8:00 PM', '3 2:00 AM', '3 8:00 AM', '3 2:00 PM', '3 8:00 PM', '4 2:00 AM',
    ]);
  });
});

describe('calendarFile', () => {
  const ics = calendarFile(planCalendar(SAMPLE, '2026-12-02'), NOW);

  it('reads back with an independent parser as one floating-time event per dose, each with an alert', () => {
    const events = readEvents(ics);
    expect(events).toHaveLength(40);
    expect(events.slice(0, 5).map(e => `${e.start} ${e.summary}`)).toEqual([
      '2026-12-02 08:00 Amoxicillin 500 mg: 1 capsule',
      '2026-12-02 08:00 Omeprazole 20 mg: 1 capsule',
      '2026-12-02 14:00 Amoxicillin 500 mg: 1 capsule',
      '2026-12-02 20:00 Amoxicillin 500 mg: 1 capsule',
      '2026-12-02 21:00 Cetirizine 10 mg: 1 tablet',
    ]);
    expect(events.at(-1)!.start + ' ' + events.at(-1)!.summary).toBe('2026-12-15 08:00 Omeprazole 20 mg: 1 capsule');
    for (const e of events) {
      expect(e.floating).toBe(true);
      expect(e.minutes).toBe(15);
      expect(e.alarm).toBe('PT0S');
    }
    expect(new Set(events.map(e => e.uid)).size).toBe(40);
    expect(events[0].description).toBe(
      '1 capsule, after food\n8:00 AM dose. Check the label before you take it.\n' +
      'SnapDose is a reading aid, not medical advice. Check every medicine and dose against the label, and with your pharmacist or doctor.',
    );
    expect(ics).not.toContain('Paracetamol');
  });

  it('uses CRLF line endings, folds at 75 octets and has the calendar envelope', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Paperbone//SnapDose//EN\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(ics).toContain('DTSTAMP:20261201T120000Z');
  });

  it('keeps the same event ids for the same doses', () => {
    const again = calendarFile(planCalendar(SAMPLE, '2026-12-02'), new Date());
    expect(readEvents(again).map(e => e.uid)).toEqual(readEvents(ics).map(e => e.uid));
    expect(readEvents(ics)[0].uid).toBe('2026-12-02-0800-amoxicillin-500-mg@snapdose.paperbone');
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
    expect(card()).toContain('40 doses from Dec 2, 2026 to Dec 15, 2026');
    expect(card()).toContain('Not in the calendar, because they have no fixed time: Paracetamol 500 mg.');
    await click(button(c(), 'Download calendar'));
    expect(downloaded).toBe('snapdose-schedule-2026-12-02.ics');
    expect(saved!.type).toBe('text/calendar;charset=utf-8');
    const contents = await new Promise<string>(resolve => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.readAsText(saved!); });
    expect(readEvents(contents)).toHaveLength(40);
  });

  it('is not on the read-only viewer', async () => {
    window.location.hash = new URL(share.scheduleLink({ meds: SAMPLE, start: '2026-12-02' })).hash;
    app = await render(ScheduleViewer);
    expect(c().querySelector('.slot')).not.toBeNull();
    expect(buttons(c(), 'Download calendar')).toHaveLength(0);
  });
});
