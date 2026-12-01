/**
 * Dose reminders in the studio: the hook that runs them while the page is open, and the card on the
 * schedule page that turns them on or off and says when the next one is.
 */

import { useCallback, useEffect, useState } from 'react';
import * as runner from './utils/reminder-runner.js';
import { nextDoses } from './utils/reminders.js';
import { clockText, type Medication } from './utils/schedule.js';

export type TestResult = 'sent' | 'blocked' | 'failed';

export interface RemindersState {
  permission: runner.Permission;
  on: boolean;
  /** Asks for permission (call from a click) and turns reminders on when it is granted. */
  enable: () => Promise<void>;
  disable: () => void;
  /** Shows a test reminder now; 'blocked' when notifications are no longer allowed. */
  test: () => Promise<TestResult>;
  /**
   * For "Show my schedule": asks for permission and turns reminders on, unless the browser cannot show
   * them, notifications are blocked, they are already on, or the user turned them off earlier.
   */
  offerOnSchedule: () => void;
}

export function useReminders(): RemindersState {
  const [permission, setPermission] = useState<runner.Permission>(runner.permission);
  const [on, setOn] = useState(() => runner.remindersOn());

  useEffect(() => {
    if (!on) return;
    void runner.registerWorker();
    const tick = () => { void runner.checkReminders(); };
    tick();
    const timer = setInterval(tick, runner.CHECK_EVERY_MS);
    // Timers are slowed in background tabs; check again as soon as the page is visible.
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [on]);

  const enable = useCallback(async () => {
    const result = await runner.enableReminders();
    setPermission(result);
    setOn(result === 'granted');
  }, []);

  const disable = useCallback(() => {
    runner.disableReminders();
    setOn(false);
  }, []);

  const test = useCallback(async (): Promise<TestResult> => {
    try {
      if (await runner.showTestReminder()) return 'sent';
    } catch (err) {
      console.error('Could not show the test reminder:', err);
      return 'failed';
    }
    // Permission was withdrawn in the browser's settings since the page loaded.
    const p = runner.permission();
    setPermission(p);
    setOn(runner.remindersOn());
    return 'blocked';
  }, []);

  const offerOnSchedule = useCallback(() => {
    const p = runner.permission();
    if (p === 'unsupported' || p === 'denied' || runner.remindersOn() || runner.turnedOffByUser()) return;
    void enable();
  }, [enable]);

  return { permission, on, enable, disable, test, offerOnSchedule };
}

function whenText(at: Date, now: Date): string {
  const sameDay = at.toDateString() === now.toDateString();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toDateString() === at.toDateString();
  const day = sameDay ? 'today' : tomorrow ? 'tomorrow' : at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return `${clockText({ hour: at.getHours(), minute: at.getMinutes() })} ${day}`;
}

export function RemindersCard({ reminders, meds, start }: { reminders: RemindersState; meds: Medication[]; start: string }) {
  const { permission, on } = reminders;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const next = nextDoses(meds, start, now);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  useEffect(() => { if (!on) setTestResult(null); }, [on]);

  return (
    <section className="card" aria-labelledby="reminders-heading">
      <h3 className="card__title" id="reminders-heading">Dose reminders</h3>

      {permission === 'unsupported' ? (
        <p className="notice">This browser cannot show reminders here. Use your phone's alarm for each dose time.</p>
      ) : permission === 'denied' ? (
        <p className="notice notice--error">
          Notifications are blocked for this site. To get reminders, allow notifications for this site in
          your browser's settings, then reload.
        </p>
      ) : on ? (
        <>
          <p className="reading" role="status">
            {next.length > 0
              ? `Reminders are on. Next: ${next.map(d => `${d.name}${d.strength ? ` ${d.strength}` : ''}, ${d.dose || 'dose not given'}`).join('; ')} at ${whenText(next[0].at, now)}.`
              : 'Reminders are on. There are no more timed doses on this schedule.'}
          </p>
          <div className="row">
            <button type="button" className="btn btn--ghost" onClick={async () => setTestResult(await reminders.test())}>
              Test reminder
            </button>
            <button type="button" className="btn btn--ghost" onClick={reminders.disable}>Turn off reminders</button>
          </div>
          <p className={testResult === 'sent' || testResult === null ? 'hint' : 'notice notice--error'} role="status" aria-live="polite">
            {testResult === 'sent' &&
              'Test reminder sent. If you did not see it, hear it or feel it vibrate, check the notification ' +
              "settings for this site and your phone's sound, vibration and Do Not Disturb settings. Dose " +
              'reminders arrive the same way.'}
            {testResult === 'failed' &&
              'This browser would not show the test reminder, so dose reminders may not appear either. Use ' +
              "your phone's alarm for each dose time."}
          </p>
        </>
      ) : (
        <>
          <p className="card__sub">Get a notification naming the medicine and dose when each timed dose is due.</p>
          <button type="button" className="btn btn--primary" onClick={() => void reminders.enable()}>Turn on dose reminders</button>
        </>
      )}

      <p className="hint">
        Reminders only appear while SnapDose is open in this browser, and phones may delay them. They are not
        an alarm: set your phone's alarm too for doses that matter. Medicines taken only when needed never get
        timed reminders.
      </p>
    </section>
  );
}
