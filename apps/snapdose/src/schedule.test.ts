import { describe, it, expect } from 'vitest';
import { parseFrequency, parseDuration, describeMedication, buildSchedule, lastDay, clockText, partOfDay, type Medication } from './utils/schedule.js';

const times = (frequency: string, instructions = '') => {
  const f = parseFrequency(frequency, instructions);
  return f.kind === 'timed' ? f.times.map(clockText) : f.kind;
};

describe('parseFrequency', () => {
  it.each([
    ['OD', ['8:00 AM']],
    ['once daily', ['8:00 AM']],
    ['daily', ['8:00 AM']],
    ['mane', ['8:00 AM']],
    ['nocte', ['9:00 PM']],
    ['at night', ['9:00 PM']],
    ['BD', ['8:00 AM', '8:00 PM']],
    ['b.i.d.', ['8:00 AM', '8:00 PM']],
    ['twice daily', ['8:00 AM', '8:00 PM']],
    ['TDS', ['8:00 AM', '2:00 PM', '8:00 PM']],
    ['t.d.s', ['8:00 AM', '2:00 PM', '8:00 PM']],
    ['three times a day', ['8:00 AM', '2:00 PM', '8:00 PM']],
    ['3 times daily', ['8:00 AM', '2:00 PM', '8:00 PM']],
    ['QDS', ['8:00 AM', '12:00 PM', '4:00 PM', '8:00 PM']],
    ['four times a day', ['8:00 AM', '12:00 PM', '4:00 PM', '8:00 PM']],
    ['every 8 hours', ['8:00 AM', '4:00 PM', '12:00 AM']],
    ['q12h', ['8:00 AM', '8:00 PM']],
    ['6 hourly', ['8:00 AM', '2:00 PM', '8:00 PM', '2:00 AM']],
    ['1-0-1', ['8:00 AM', '9:00 PM']],
    ['1-1-1', ['8:00 AM', '2:00 PM', '9:00 PM']],
    ['0-0-1', ['9:00 PM']],
  ])('%s', (text, expected) => {
    expect(times(text)).toEqual(expected);
  });

  it('takes night timing from the instructions for a once-a-day medicine', () => {
    expect(times('once a day', 'at bedtime')).toEqual(['9:00 PM']);
    expect(times('once a day', 'take on an empty stomach')).toEqual(['8:00 AM']);
  });

  it('moves a before-breakfast dose 30 minutes earlier, and every dose of a before-food medicine', () => {
    expect(times('OD', 'before breakfast')).toEqual(['7:30 AM']);
    expect(times('once daily', 'Take 30 minutes before breakfast')).toEqual(['7:30 AM']);
    expect(times('BD', 'before breakfast')).toEqual(['7:30 AM', '8:00 PM']); // only the morning dose is before breakfast
    expect(times('TDS', 'before food')).toEqual(['7:30 AM', '1:30 PM', '7:30 PM']);
    expect(times('BD', 'before meals')).toEqual(['7:30 AM', '7:30 PM']);
    expect(times('every 8 hours', 'before food')).toEqual(['7:30 AM', '3:30 PM', '11:30 PM']);
    expect(times('1-0-1', 'before food')).toEqual(['7:30 AM', '8:30 PM']);
    expect(parseFrequency('OD', 'before breakfast').label).toBe('Once a day, before breakfast: 7:30 AM');
    expect(parseFrequency('TDS', 'before food').label).toBe('3 times a day, before food: 7:30 AM, 1:30 PM, 7:30 PM');
  });

  it('leaves after-food, with-food and night doses at their default times', () => {
    expect(times('TDS', 'after food')).toEqual(['8:00 AM', '2:00 PM', '8:00 PM']);
    expect(times('BD', 'with food')).toEqual(['8:00 AM', '8:00 PM']);
    expect(times('nocte', 'before breakfast')).toEqual(['9:00 PM']);
    expect(parseFrequency('nocte', 'before breakfast').label).toBe('Once a day at night: 9:00 PM');
    expect(parseFrequency('PRN', 'before food').kind).toBe('as-needed');
  });

  it('keeps as-needed medicines off the timed schedule, with interval and daily maximum', () => {
    expect(parseFrequency('every 6 hours when required for pain', 'Max 8 tablets in 24 hours')).toEqual({
      kind: 'as-needed', minHours: 6, maxPerDay: '8 tablets in 24 hours',
      label: 'As needed, at least 6 hours apart, no more than 8 tablets in 24 hours',
    });
    expect(parseFrequency('PRN')).toMatchObject({ kind: 'as-needed', minHours: null, maxPerDay: null, label: 'As needed' });
    expect(parseFrequency('every 4-6 hours as needed').kind).toBe('as-needed');
  });

  it('reads as needed from the instructions too, never putting it on fixed times', () => {
    // The live worker returned the sample's Paracetamol line this way.
    expect(parseFrequency('every 6 hours', 'when required for pain Max 8 tablets in 24 hours')).toEqual({
      kind: 'as-needed', minHours: 6, maxPerDay: '8 tablets in 24 hours',
      label: 'As needed, at least 6 hours apart, no more than 8 tablets in 24 hours',
    });
  });

  it.each(['', 'as directed', 'every 30 hours', 'every 1 hour', '0-0-0', 'weekly'])('flags "%s" for the pharmacist', text => {
    const f = parseFrequency(text);
    expect(f.kind).toBe('unknown');
    expect(f.label).toMatch(/pharmacist/);
  });
});

describe('parseDuration', () => {
  it.each([
    ['7 days', 7], ['for 14 days', 14], ['x 5 days', 5], ['2 weeks', 14], ['one week', 7], ['7/7', 7], ['2/52', 14], ['5d', 5],
  ])('%s', (text, days) => {
    expect(parseDuration(text)?.days).toBe(days);
  });

  it('labels months as approximate and returns null for no duration', () => {
    expect(parseDuration('1 month')).toEqual({ days: 30, label: '30 days (about 1 month)' });
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('until finished')).toBeNull();
    expect(parseDuration('0 days')).toBeNull();
  });
});

describe('describeMedication', () => {
  it('says how the app read each medicine', () => {
    expect(describeMedication({ frequency: 'TDS', instructions: 'after food', duration: '7 days' }))
      .toBe('3 times a day: 8:00 AM, 2:00 PM, 8:00 PM, for 7 days');
    expect(describeMedication({ frequency: 'nocte', instructions: '', duration: '' })).toBe('Once a day at night: 9:00 PM');
    expect(describeMedication({ frequency: 'as directed', instructions: '', duration: '5 days' }))
      .toBe('"as directed" could not be read. Check with your pharmacist.');
  });
});

describe('buildSchedule', () => {
  const med = (id: string, name: string, strength: string, dose: string, frequency: string, instructions: string, duration: string): Medication =>
    ({ id, name, strength, dose, frequency, instructions, duration });

  // The medicines on the SAMPLE prescription (public/sample-prescription.jpg).
  const SAMPLE = [
    med('a', 'Amoxicillin', '500 mg', '1 capsule', 'TDS', 'after food', '7 days'),
    med('p', 'Paracetamol', '500 mg', '2 tablets', 'every 6 hours when required', 'for pain. Max 8 tablets in 24 hours', ''),
    med('o', 'Omeprazole', '20 mg', '1 capsule', 'OD', 'before breakfast', '14 days'),
    med('c', 'Cetirizine', '10 mg', '1 tablet', 'nocte', '', '5 days'),
  ];

  it('groups the sample prescription by time of day, with as-needed medicines apart', () => {
    const s = buildSchedule(SAMPLE, '2026-12-02');
    expect(s.slots.map(slot => [clockText(slot.time), slot.doses.map(d => d.name)])).toEqual([
      ['7:30 AM', ['Omeprazole']],
      ['8:00 AM', ['Amoxicillin']],
      ['2:00 PM', ['Amoxicillin']],
      ['8:00 PM', ['Amoxicillin']],
      ['9:00 PM', ['Cetirizine']],
    ]);
    expect(s.slots[0].doses[0]).toEqual({
      medId: 'o', name: 'Omeprazole', strength: '20 mg', dose: '1 capsule', instructions: 'before breakfast', until: '2026-12-15',
    });
    expect(s.slots[1].doses[0].until).toBe('2026-12-08'); // 7 days: Dec 2 to Dec 8
    expect(s.asNeeded).toEqual([expect.objectContaining({
      name: 'Paracetamol', label: 'As needed, at least 6 hours apart, no more than 8 tablets in 24 hours', until: null,
    })]);
    expect(s.unclear).toEqual([]);
  });

  it('puts unreadable frequencies in their own list, never on the schedule', () => {
    const s = buildSchedule([med('x', 'Prednisolone', '5 mg', '', 'as directed', '', '')], '2026-12-02');
    expect(s.slots).toEqual([]);
    expect(s.unclear).toEqual([{ medId: 'x', name: 'Prednisolone', label: '"as directed" could not be read. Check with your pharmacist.' }]);
  });

  it('puts after-midnight doses at the end of the day', () => {
    const s = buildSchedule([med('i', 'Ibuprofen', '200 mg', '1 tablet', '6 hourly', '', '')], '2026-12-02');
    expect(s.slots.map(slot => clockText(slot.time))).toEqual(['8:00 AM', '2:00 PM', '8:00 PM', '2:00 AM']);
  });

  it('counts the start day in the course length', () => {
    expect(lastDay('2026-12-30', 3)).toBe('2027-01-01');
    expect(lastDay('2026-12-02', 1)).toBe('2026-12-02');
  });

  it('names the part of the day', () => {
    expect([8, 14, 20, 21, 2].map(hour => partOfDay({ hour, minute: 0 }))).toEqual(['Morning', 'Afternoon', 'Evening', 'Night', 'Night']);
  });
});
