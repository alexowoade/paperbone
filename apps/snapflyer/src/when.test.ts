import { describe, it, expect } from 'vitest';
import { parseDateText, parseTime, parseTimeRange, resolveWhen, describeEventTime, validZone, zonedTimeToUtc, whenFieldsFromEvent } from './utils/when.js';

const day = (year: number, month: number, d: number) => ({ year, month, day: d });
const when = (date: string, startTime = '', endTime = '', timezone = '') => ({ date, startTime, endTime, timezone });

describe('printed dates', () => {
  it.each([
    ['15 Oct - 14 Dec 2026', day(2026, 10, 15), day(2026, 12, 14)],
    ['15 Oct – 14 Dec 2026', day(2026, 10, 15), day(2026, 12, 14)],
    ['Oct 15 - Dec 14, 2026', day(2026, 10, 15), day(2026, 12, 14)],
    ['15 octobre au 14 décembre 2026', day(2026, 10, 15), day(2026, 12, 14)],
    ['20th - 22nd December 2026', day(2026, 12, 20), day(2026, 12, 22)],
    ['15-17 Oct 2026', day(2026, 10, 15), day(2026, 10, 17)],
    ['28 Dec - 3 Jan 2027', day(2026, 12, 28), day(2027, 1, 3)],
    ['Saturday 17 October 2026', day(2026, 10, 17), day(2026, 10, 17)],
    ['December 20, 2026', day(2026, 12, 20), day(2026, 12, 20)],
    ['2026-10-15', day(2026, 10, 15), day(2026, 10, 15)],
    ['2026-10-15 to 2026-10-18', day(2026, 10, 15), day(2026, 10, 18)],
    ['15/10/2026', day(2026, 10, 15), day(2026, 10, 15)],
    ['17 Okt. 2026', day(2026, 10, 17), day(2026, 10, 17)],
  ])('%s', (text, first, last) => {
    expect(parseDateText(text, 'Europe/Brussels')).toEqual({ first, last });
  });

  it('reads an ambiguous numeric date month first only in the Americas', () => {
    expect(parseDateText('05.06.2026', 'Europe/Brussels')!.first).toEqual(day(2026, 6, 5));
    expect(parseDateText('05.06.2026', 'America/New_York')!.first).toEqual(day(2026, 5, 6));
    expect(parseDateText('05.28.2023', 'Europe/Brussels')!.first).toEqual(day(2023, 5, 28)); // 28 cannot be a month
  });

  it.each(['Every Friday', 'Sat 20 Dec', '17-03', '31 Feb 2026', '14 Dec - 15 Oct 2026', ''])('rejects "%s"', text => {
    expect(parseDateText(text, 'UTC')).toBeNull();
  });
});

describe('printed times', () => {
  it.each([
    ['14H', 14, 0], ['14h30', 14, 30], ['14:00', 14, 0], ['2pm', 14, 0], ['2:30 p.m.', 14, 30],
    ['12am', 0, 0], ['12pm', 12, 0], ['19.30', 19, 30], ['9', 9, 0], ['21 h', 21, 0],
  ])('%s', (text, hour, minute) => {
    expect(parseTime(text)).toEqual({ hour, minute });
  });

  it.each(['25H', '13pm', '14h75', 'noonish', ''])('rejects "%s"', text => {
    expect(parseTime(text)).toBeNull();
  });

  it('reads a range typed in one field', () => {
    expect(parseTimeRange('14H-17H')).toEqual([{ hour: 14, minute: 0 }, { hour: 17, minute: 0 }]);
    expect(parseTimeRange('2-5pm')).toEqual([{ hour: 14, minute: 0 }, { hour: 17, minute: 0 }]);
    expect(parseTimeRange('10am to 2pm')).toEqual([{ hour: 10, minute: 0 }, { hour: 14, minute: 0 }]);
  });
});

describe('time zones', () => {
  it('accepts IANA zones and rejects anything else', () => {
    expect(validZone('Europe/Brussels')).toBe('Europe/Brussels');
    expect(validZone(' Africa/Lagos ')).toBe('Africa/Lagos');
    expect(validZone('Brussels')).toBeNull();
    expect(validZone('Mars/Base')).toBeNull();
    expect(validZone('')).toBeNull();
  });

  it('converts wall-clock time in a zone to UTC across daylight saving', () => {
    // Brussels is UTC+2 in summer time (until 25 Oct 2026) and UTC+1 after.
    expect(zonedTimeToUtc(day(2026, 10, 15), { hour: 14, minute: 0 }, 'Europe/Brussels').toISOString()).toBe('2026-10-15T12:00:00.000Z');
    expect(zonedTimeToUtc(day(2026, 12, 14), { hour: 17, minute: 0 }, 'Europe/Brussels').toISOString()).toBe('2026-12-14T16:00:00.000Z');
    expect(zonedTimeToUtc(day(2026, 3, 8), { hour: 9, minute: 30 }, 'America/New_York').toISOString()).toBe('2026-03-08T13:30:00.000Z');
  });
});

describe('resolveWhen', () => {
  it('Atelier flyer: 15 Oct - 14 Dec 2026, 14H-17H, Brussels', () => {
    const r = resolveWhen(when('15 Oct - 14 Dec 2026', '14H', '17H', 'Europe/Brussels'), 'America/New_York')!;
    expect(r.start).toBe('2026-10-15T12:00:00.000Z'); // 14:00 Brussels summer time
    expect(r.end).toBe('2026-12-14T16:00:00.000Z'); // 17:00 Brussels winter time
    expect(r.timezone).toBe('Europe/Brussels');
  });

  it('reads times printed inside the date text', () => {
    const r = resolveWhen(when('Sat 17 Oct 2026 14H-17H', '', '', 'Europe/Brussels'), 'UTC')!;
    expect([r.start, r.end]).toEqual(['2026-10-17T12:00:00.000Z', '2026-10-17T15:00:00.000Z']);
    const pm = resolveWhen(when('December 20, 2026 6:00 PM', '', '', 'Africa/Lagos'), 'UTC')!;
    expect(pm.start).toBe('2026-12-20T17:00:00.000Z');
  });

  it('defaults to midnight plus 2 hours only when no time is printed at all', () => {
    const r = resolveWhen(when('15 Oct 2026', '', '', 'Europe/Brussels'), 'UTC')!;
    expect([r.start, r.end]).toEqual(['2026-10-14T22:00:00.000Z', '2026-10-15T00:00:00.000Z']);
    expect(r.startTime).toBeNull();
  });

  it('runs 2 hours from a start time with no end time, and past midnight for 22H-02H', () => {
    const r = resolveWhen(when('15 Oct 2026', '20H', '', 'UTC'), 'UTC')!;
    expect([r.start, r.end]).toEqual(['2026-10-15T20:00:00.000Z', '2026-10-15T22:00:00.000Z']);
    const late = resolveWhen(when('15 Oct 2026', '22H', '02H', 'UTC'), 'UTC')!;
    expect(late.end).toBe('2026-10-16T02:00:00.000Z');
  });

  it('uses the fallback zone when the zone is missing or not real', () => {
    expect(resolveWhen(when('15 Oct 2026', '14H', '', ''), 'Africa/Lagos')!.timezone).toBe('Africa/Lagos');
    expect(resolveWhen(when('15 Oct 2026', '14H', '', 'Brussels'), 'Africa/Lagos')!.timezone).toBe('Africa/Lagos');
  });

  it('returns null for a date that is not on a calendar', () => {
    expect(resolveWhen(when('Every Friday', '19H'), 'UTC')).toBeNull();
  });
});

describe('describeEventTime', () => {
  function eventFrom(fields: ReturnType<typeof when>) {
    const r = resolveWhen(fields, 'UTC')!;
    return { date: r.start, endDate: r.end, timezone: r.timezone, when: fields };
  }

  it('shows the range, the printed times, and which dates the calendar file uses', () => {
    const text = describeEventTime(eventFrom(when('15 Oct - 14 Dec 2026', '14H', '17H', 'Europe/Brussels')));
    expect(text.day).toBe('Thu, Oct 15, 2026 to Mon, Dec 14, 2026');
    expect(text.time).toBe('2:00 PM to 5:00 PM');
    expect(text.calendar).toBe('The calendar file starts Thu, Oct 15, 2026, 2:00 PM and ends Mon, Dec 14, 2026, 5:00 PM, Brussels time (Europe/Brussels).');
  });

  it('says when the midnight default is used', () => {
    const text = describeEventTime(eventFrom(when('15 Oct 2026', '', '', 'Europe/Brussels')));
    expect(text.day).toBe('Thursday, October 15, 2026');
    expect(text.time).toBe('Time not on flyer');
    expect(text.calendar).toContain('The flyer gives no time, so it starts at midnight and ends 2 hours later on the last day.');
  });

  it('keeps a printed-only date as text with no calendar file', () => {
    expect(describeEventTime({ date: 'Every Friday', timezone: 'UTC' })).toEqual({ day: 'Every Friday', time: '', calendar: null });
  });

  it('derives editable fields for events with no printed fields, such as the demo', () => {
    expect(whenFieldsFromEvent({ date: '2026-12-20T18:00:00+01:00', timezone: 'Africa/Lagos' })).toEqual({
      date: 'December 20, 2026', startTime: '18:00', endTime: '', timezone: 'Africa/Lagos',
    });
  });
});
