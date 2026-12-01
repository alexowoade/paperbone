import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { dosesBetween, nextDoses, reminderText } from './utils/reminders.js';
import * as runner from './utils/reminder-runner.js';
import * as share from './utils/share.js';
import * as vision from './utils/vision.js';
import { buildSchedule, clockText, type Medication } from './utils/schedule.js';
import App from './App.tsx';
import { render, button, click, pickFile, waitFor, text, type Rendered } from '../../../test/react-dom.js';

vi.mock('./utils/vision.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/vision.js')>();
  return { ...actual, readPrescription: vi.fn() };
});

const med = (id: string, name: string, strength: string, dose: string, frequency: string, instructions: string, duration: string): Medication =>
  ({ id, name, strength, dose, frequency, instructions, duration });
const SAMPLE = [
  med('a', 'Amoxicillin', '500 mg', '1 capsule', 'TDS', 'after food', '7 days'),
  med('p', 'Paracetamol', '500 mg', '2 tablets', 'every 6 hours', 'when required for pain, Max 8 tablets in 24 hours', ''),
  med('o', 'Omeprazole', '20 mg', '1 capsule', 'OD', 'before breakfast', '14 days'),
  med('c', 'Cetirizine', '10 mg', '1 tablet', 'nocte', '', '5 days'),
];
const at = (iso: string, h: number, m = 0) => { const [y, mo, d] = iso.split('-').map(Number); return new Date(y, mo - 1, d, h, m); };
const summary = (doses: ReturnType<typeof dosesBetween>) => doses.map(d => `${d.at.getMonth() + 1}/${d.at.getDate()} ${clockText(d.time)} ${d.name}`);

// ============================================================================
// Which doses are due: the same rules as the schedule page
// ============================================================================

describe('dosesBetween', () => {
  it('gives one day of the sample at the schedule page times, with no as-needed medicine', () => {
    const day = dosesBetween(SAMPLE, '2026-12-02', at('2026-12-02', 5), at('2026-12-03', 5));
    expect(summary(day)).toEqual([
      '12/2 7:30 AM Omeprazole', '12/2 8:00 AM Amoxicillin', '12/2 2:00 PM Amoxicillin', '12/2 8:00 PM Amoxicillin', '12/2 9:00 PM Cetirizine',
    ]);
    expect(day.some(d => d.name === 'Paracetamol')).toBe(false);
  });

  it('matches the schedule page slot for slot', () => {
    const page = buildSchedule(SAMPLE, '2026-12-02').slots.flatMap(s => s.doses.map(d => `${clockText(s.time)} ${d.name}`));
    const due = dosesBetween(SAMPLE, '2026-12-02', at('2026-12-02', 5), at('2026-12-03', 5)).map(d => `${clockText(d.time)} ${d.name}`);
    expect(due).toEqual(page);
  });

  it('starts on the first day and stops after each course ends', () => {
    expect(dosesBetween(SAMPLE, '2026-12-02', at('2026-12-01', 5), at('2026-12-02', 5))).toEqual([]);
    // Cetirizine runs 5 days (Dec 2-6), Amoxicillin 7 (Dec 2-8), Omeprazole 14 (Dec 2-15).
    const dec6 = summary(dosesBetween(SAMPLE, '2026-12-02', at('2026-12-06', 5), at('2026-12-07', 5)));
    const dec7 = summary(dosesBetween(SAMPLE, '2026-12-02', at('2026-12-07', 5), at('2026-12-08', 5)));
    const dec9 = summary(dosesBetween(SAMPLE, '2026-12-02', at('2026-12-09', 5), at('2026-12-10', 5)));
    expect(dec6).toContain('12/6 9:00 PM Cetirizine');
    expect(dec7.some(s => s.includes('Cetirizine'))).toBe(false);
    expect(dec7).toContain('12/7 8:00 PM Amoxicillin');
    expect(dec9).toEqual(['12/9 7:30 AM Omeprazole']);
  });

  it('puts a small-hours dose on the next calendar date, after its course day', () => {
    const q6 = [med('i', 'Ibuprofen', '200 mg', '1 tablet', '6 hourly', '', '1 day')];
    expect(summary(dosesBetween(q6, '2026-12-02', at('2026-12-02', 0), at('2026-12-04', 0)))).toEqual([
      '12/2 8:00 AM Ibuprofen', '12/2 2:00 PM Ibuprofen', '12/2 8:00 PM Ibuprofen', '12/3 2:00 AM Ibuprofen',
    ]);
  });

  it('includes a dose exactly at the end of the window and excludes one exactly at the start', () => {
    expect(summary(dosesBetween(SAMPLE, '2026-12-02', at('2026-12-02', 7, 29), at('2026-12-02', 8)))).toEqual([
      '12/2 7:30 AM Omeprazole', '12/2 8:00 AM Amoxicillin',
    ]);
    expect(dosesBetween(SAMPLE, '2026-12-02', at('2026-12-02', 8), at('2026-12-02', 8, 1))).toEqual([]);
  });

  it('never reminds for as-needed or unreadable medicines, however their text is written', () => {
    const meds = [
      med('p1', 'Paracetamol', '500 mg', '2 tablets', 'QDS', 'when required', ''),
      med('p2', 'Salbutamol', '100 mcg', '2 puffs', 'PRN', '', ''),
      med('x', 'Prednisolone', '5 mg', '6 tablets', 'as directed', '', ''),
    ];
    expect(dosesBetween(meds, '2026-12-02', at('2026-12-02', 0), at('2026-12-09', 0))).toEqual([]);
    expect(nextDoses(meds, '2026-12-02', at('2026-12-02', 0))).toEqual([]);
  });

  it('gives each dose a stable key, so a reminder is shown once', () => {
    const a = dosesBetween(SAMPLE, '2026-12-02', at('2026-12-02', 7), at('2026-12-02', 9));
    const b = dosesBetween(SAMPLE, '2026-12-02', at('2026-12-02', 7, 29), at('2026-12-02', 8, 30));
    expect(a.map(d => d.key)).toEqual(b.map(d => d.key));
    expect(new Set(a.map(d => d.key)).size).toBe(a.length);
  });
});

describe('nextDoses and reminderText', () => {
  it('finds the next doses due, together', () => {
    expect(summary(nextDoses(SAMPLE, '2026-12-02', at('2026-12-02', 7)))).toEqual(['12/2 7:30 AM Omeprazole']);
    expect(summary(nextDoses(SAMPLE, '2026-12-02', at('2026-12-02', 7, 30)))).toEqual(['12/2 8:00 AM Amoxicillin']);
    expect(summary(nextDoses(SAMPLE, '2026-12-02', at('2026-12-02', 20, 30)))).toEqual(['12/2 9:00 PM Cetirizine']);
  });

  it('finds doses due at the same time together', () => {
    const two = [SAMPLE[0], med('m', 'Metformin', '500 mg', '1 tablet', 'BD', 'with food', '')];
    expect(summary(nextDoses(two, '2026-12-02', at('2026-12-02', 7)))).toEqual(['12/2 8:00 AM Amoxicillin', '12/2 8:00 AM Metformin']);
  });

  it('names the medicine and dose', () => {
    const [amox] = dosesBetween(SAMPLE, '2026-12-02', at('2026-12-02', 7, 45), at('2026-12-02', 8));
    expect(reminderText(amox)).toEqual({
      title: 'Time for Amoxicillin 500 mg',
      body: '1 capsule · after food · 8:00 AM dose. Check the label before you take it.',
    });
  });
});

// ============================================================================
// Running reminders in the browser
// ============================================================================

const shown: Array<{ title: string; body?: string; tag?: string }> = [];
class FakeNotification {
  static permission: NotificationPermission = 'default';
  static requestPermission = vi.fn(async () => { FakeNotification.permission = 'granted'; return 'granted' as NotificationPermission; });
  constructor(title: string, options?: NotificationOptions) { shown.push({ title, body: options?.body, tag: options?.tag }); }
}

function installNotifications(permission: NotificationPermission = 'default') {
  FakeNotification.permission = permission;
  FakeNotification.requestPermission.mockClear();
  shown.length = 0;
  vi.stubGlobal('Notification', FakeNotification);
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
}

describe('reminder runner', () => {
  beforeEach(() => installNotifications('granted'));
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows each due dose once, from the saved schedule only', async () => {
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    await runner.enableReminders(at('2026-12-02', 7, 25).getTime());
    expect(await runner.checkReminders(at('2026-12-02', 7, 29).getTime())).toEqual([]);
    expect((await runner.checkReminders(at('2026-12-02', 7, 30).getTime())).map(d => d.name)).toEqual(['Omeprazole']);
    expect(await runner.checkReminders(at('2026-12-02', 7, 59).getTime())).toEqual([]);
    const due = await runner.checkReminders(at('2026-12-02', 8, 0).getTime());
    expect(due.map(d => d.name)).toEqual(['Amoxicillin']);
    expect(shown.map(s => s.title)).toEqual(['Time for Omeprazole 20 mg', 'Time for Amoxicillin 500 mg']);
    expect(await runner.checkReminders(at('2026-12-02', 8, 1).getTime())).toEqual([]);
    expect(shown).toHaveLength(2);
  });

  it('does not announce doses missed long ago, only within the grace period', async () => {
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    await runner.enableReminders(at('2026-12-02', 6).getTime());
    // The page was closed at 6 AM and opened again at 2:05 PM: the 8 AM doses are not announced late.
    const late = await runner.checkReminders(at('2026-12-02', 14, 5).getTime());
    expect(late.map(d => `${clockText(d.time)} ${d.name}`)).toEqual(['2:00 PM Amoxicillin']);
    expect(runner.GRACE_MS).toBe(10 * 60 * 1000);
  });

  it('does not announce a dose twice when the device clock is set back', async () => {
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    await runner.enableReminders(at('2026-12-02', 7, 29).getTime());
    expect(await runner.checkReminders(at('2026-12-02', 7, 35).getTime())).toHaveLength(1);
    expect(await runner.checkReminders(at('2026-12-02', 8, 1).getTime())).toHaveLength(1);
    expect(await runner.checkReminders(at('2026-12-02', 7, 28).getTime())).toEqual([]); // clock set back
    expect(await runner.checkReminders(at('2026-12-02', 8, 2).getTime())).toEqual([]);
    expect(shown).toHaveLength(2);
  });

  it('does nothing when reminders are off, permission is not granted, or no schedule is saved', async () => {
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    expect(await runner.checkReminders(at('2026-12-02', 8).getTime())).toEqual([]); // never turned on
    await runner.enableReminders(at('2026-12-02', 7).getTime());
    runner.disableReminders();
    expect(await runner.checkReminders(at('2026-12-02', 8).getTime())).toEqual([]);
    await runner.enableReminders(at('2026-12-02', 9).getTime());
    share.clearSchedule();
    expect(await runner.checkReminders(at('2026-12-02', 14).getTime())).toEqual([]);
    FakeNotification.permission = 'denied';
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    expect(await runner.checkReminders(at('2026-12-02', 20).getTime())).toEqual([]);
    expect(shown).toEqual([]);
  });

  it('shows a test reminder now, with its own tag each time, without touching the dose reminders', async () => {
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    await runner.enableReminders(at('2026-12-02', 7, 25).getTime());
    const before = localStorage.getItem(runner.SETTINGS_KEY);
    expect(await runner.showTestReminder(1)).toBe(true);
    expect(await runner.showTestReminder(2)).toBe(true);
    expect(shown).toEqual([
      { title: 'Test reminder from SnapDose', body: runner.TEST_REMINDER.body, tag: 'snapdose-test-1' },
      { title: 'Test reminder from SnapDose', body: runner.TEST_REMINDER.body, tag: 'snapdose-test-2' },
    ]);
    expect(localStorage.getItem(runner.SETTINGS_KEY)).toBe(before);
    expect((await runner.checkReminders(at('2026-12-02', 7, 30).getTime())).map(d => d.name)).toEqual(['Omeprazole']);

    FakeNotification.permission = 'denied';
    expect(await runner.showTestReminder()).toBe(false);
    expect(shown).toHaveLength(3);
  });

  it('shows test and dose reminders through the service worker when there is one, with the same options', async () => {
    const showNotification = vi.fn(async () => {});
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { register: vi.fn(async () => ({})), getRegistration: vi.fn(async () => ({ showNotification })) },
    });
    try {
      share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
      await runner.enableReminders(at('2026-12-02', 7, 25).getTime());
      await runner.showTestReminder(5);
      await runner.checkReminders(at('2026-12-02', 7, 30).getTime());
      expect(showNotification.mock.calls).toEqual([
        ['Test reminder from SnapDose', { body: runner.TEST_REMINDER.body, tag: 'snapdose-test-5', requireInteraction: true }],
        ['Time for Omeprazole 20 mg', { body: '1 capsule · before breakfast · 7:30 AM dose. Check the label before you take it.', tag: '2026-12-02|7:30 AM|saved-2', requireInteraction: true }],
      ]);
      expect(shown).toEqual([]); // nothing went through new Notification()
    } finally {
      delete (navigator as { serviceWorker?: unknown }).serviceWorker;
    }
  });

  it('reports a browser without notifications as unsupported', async () => {
    vi.stubGlobal('Notification', undefined);
    delete (window as { Notification?: unknown }).Notification;
    expect(runner.permission()).toBe('unsupported');
    expect(await runner.enableReminders()).toBe('unsupported');
  });
});

// ============================================================================
// The studio UI
// ============================================================================

const REPLY: vision.PrescriptionReply = {
  type: 'prescription', confidence: 0.95,
  medications: SAMPLE.map(m => ({ name: m.name, strength: m.strength, dose: m.dose, frequency: m.frequency, instructions: m.instructions || null, duration: m.duration || null })),
  metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
};

describe('reminders in SnapDose', () => {
  let app: Rendered | null = null;
  const readPrescription = vi.mocked(vision.readPrescription);

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  });
  afterEach(() => {
    app?.unmount();
    app = null;
    readPrescription.mockReset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const c = () => app!.container;
  const card = () => text(c().querySelector('#reminders-heading')!.closest('section')!);

  async function confirmSample() {
    app = await render(App);
    readPrescription.mockResolvedValueOnce(REPLY);
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([1])], 'rx.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check each medicine'));
    await click(c().querySelector<HTMLInputElement>('.check input')!);
  }

  it('asks for permission when the schedule is shown, then reminds at the dose time with the medicine and dose', async () => {
    installNotifications('default');
    vi.setSystemTime(at('2026-12-02', 7, 28));
    await confirmSample();
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
    await click(button(c(), 'Show my schedule'));
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(card()).toContain('Reminders are on.'));
    expect(card()).toContain('Next: Omeprazole 20 mg, 1 capsule at 7:30 AM today.');
    expect(card()).toContain('Reminders only appear while SnapDose is open in this browser');

    await act(async () => { vi.advanceTimersByTime(3 * 60 * 1000); });
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown).toEqual([
      { title: 'Time for Omeprazole 20 mg', body: '1 capsule · before breakfast · 7:30 AM dose. Check the label before you take it.', tag: '2026-12-02|7:30 AM|saved-2' },
    ]);
    for (let i = 0; i < 60; i++) await act(async () => { vi.advanceTimersByTime(runner.CHECK_EVERY_MS); });
    await waitFor(() => expect(shown).toHaveLength(2));
    expect(shown[1]).toEqual(
      { title: 'Time for Amoxicillin 500 mg', body: '1 capsule · after food · 8:00 AM dose. Check the label before you take it.', tag: '2026-12-02|8:00 AM|saved-0' },
    );

    // Through the rest of the day: Paracetamol, taken only when needed, never gets a reminder.
    for (let i = 0; i < 14 * 2 * 60; i++) await act(async () => { vi.advanceTimersByTime(runner.CHECK_EVERY_MS); });
    await waitFor(() => expect(shown.map(s => s.title)).toEqual([
      'Time for Omeprazole 20 mg', 'Time for Amoxicillin 500 mg', 'Time for Amoxicillin 500 mg', 'Time for Amoxicillin 500 mg', 'Time for Cetirizine 10 mg',
    ]));
    expect(shown.some(s => s.title.includes('Paracetamol'))).toBe(false);
  });

  it('turns reminders on at Show my schedule when permission was granted before, but respects an earlier Turn off', async () => {
    installNotifications('granted');
    vi.setSystemTime(at('2026-12-02', 7));
    await confirmSample();
    await click(button(c(), 'Show my schedule'));
    await waitFor(() => expect(card()).toContain('Reminders are on.'));
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled(); // nothing to ask
    await click(button(c(), 'Turn off reminders'));
    app!.unmount();

    // A new prescription later: the user's earlier choice stands.
    await confirmSample();
    await click(button(c(), 'Show my schedule'));
    expect(card()).toContain('Turn on dose reminders');
    expect(runner.remindersOn()).toBe(false);
  });

  it('offers a button after a reload, explains blocked notifications, and can be turned off', async () => {
    installNotifications('default');
    vi.setSystemTime(at('2026-12-02', 7));
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    app = await render(App);
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled(); // no prompt without a click
    await click(button(c(), 'Turn on dose reminders'));
    await waitFor(() => expect(card()).toContain('Reminders are on.'));
    await click(button(c(), 'Turn off reminders'));
    expect(card()).toContain('Turn on dose reminders');
    vi.setSystemTime(at('2026-12-02', 8, 1));
    await act(async () => { vi.advanceTimersByTime(runner.CHECK_EVERY_MS * 4); });
    expect(shown).toEqual([]);
    app.unmount();

    installNotifications('denied');
    app = await render(App);
    expect(card()).toContain('Notifications are blocked for this site.');
  });

  it('has a Test reminder button beside Turn off reminders that shows one now and says what to check', async () => {
    installNotifications('granted');
    vi.setSystemTime(at('2026-12-02', 10));
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    await runner.enableReminders(Date.now());
    app = await render(App);
    const row = button(c(), 'Test reminder').closest('.row')!;
    expect(Array.from(row.querySelectorAll('button')).map(text)).toEqual(['Test reminder', 'Turn off reminders']);

    await click(button(c(), 'Test reminder'));
    await waitFor(() => expect(card()).toContain('Test reminder sent.'));
    expect(shown.map(s => s.title)).toEqual(['Test reminder from SnapDose']);
    expect(card()).toContain("check the notification settings for this site and your phone's sound, vibration and Do Not Disturb settings");
    expect(card()).toContain('Reminders are on. Next: Amoxicillin 500 mg, 1 capsule at 2:00 PM today.');

    // The browser refuses to show it.
    class Refusing extends FakeNotification { constructor() { super('refused'); throw new TypeError('Illegal constructor'); } }
    vi.stubGlobal('Notification', Refusing);
    await click(button(c(), 'Test reminder'));
    await waitFor(() => expect(card()).toContain('This browser would not show the test reminder'));

    // Notifications were blocked in the browser settings since the page loaded.
    installNotifications('denied');
    await click(button(c(), 'Test reminder'));
    await waitFor(() => expect(card()).toContain('Notifications are blocked for this site.'));
    expect(shown).toEqual([]);
    expect(c().textContent).not.toContain('Test reminder');
  });

  it('stops reminding when the schedule is removed from the device', async () => {
    installNotifications('granted');
    vi.setSystemTime(at('2026-12-02', 7, 50));
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    await runner.enableReminders(Date.now());
    app = await render(App);
    await click(button(c(), 'Remove this schedule from this device'));
    vi.setSystemTime(at('2026-12-02', 8, 1));
    await act(async () => { vi.advanceTimersByTime(runner.CHECK_EVERY_MS * 4); });
    expect(shown).toEqual([]);
  });
});
