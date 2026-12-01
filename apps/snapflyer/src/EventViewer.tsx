/**
 * The guest's event page, served on the viewer origin (snapflyer-view.pages.dev). It reads the event
 * from the #e= fragment and shows it read-only: no scanning, editing, storage or gate keys.
 */

import { useEffect, useState } from 'react';
import { FlyerView, themeShell } from './App.tsx';
import * as share from './utils/share.js';
import * as ics from './utils/ics.js';
import * as theme from './utils/theme.js';
import * as timezone from './utils/timezone.js';
import { hasCalendarDate } from './utils/scan.js';
import type { TimezoneBannerData } from './types.js';

export function EventViewer() {
  const [hash, setHash] = useState(() => window.location.hash);
  const [timezoneData, setTimezoneData] = useState<TimezoneBannerData | null>(null);

  // Opening another event link in the same tab only changes the fragment.
  useEffect(() => {
    const onChange = () => { setHash(window.location.hash); setTimezoneData(null); };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const shared = hash ? share.parseEventLink(hash) : null;
  const event = shared?.event ?? null;
  const themeData = shared?.theme ?? null;

  useEffect(() => {
    document.title = event ? `${event.title} · SnapFlyer` : 'SnapFlyer event';
    if (themeData) theme.applyThemeToDocument(themeData);
  }, [event?.title, themeData]);

  const { className, style } = themeShell(themeData);
  const link = event ? `${share.VIEW_ORIGIN}/${hash}` : null;

  return (
    <div className={`app ${className}`} style={style}>
      <header className="topbar">
        <div className="topbar__inner">
          <div className="brand">
            <span className="brand__stub" aria-hidden="true">✈️</span>
            <span className="brand__text">
              <span className="brand__name">SnapFlyer</span>
              <span className="brand__tag">Event</span>
            </span>
          </div>
        </div>
      </header>

      <main className="main">
        {event ? (
          <FlyerView
            eventData={event}
            themeData={themeData}
            timezoneData={timezoneData}
            onUpdateTimezone={() => {
              if (hasCalendarDate(event)) setTimezoneData(timezone.getTimezoneBannerData(event.date, event.timezone));
            }}
            onDownloadICS={() => {
              if (hasCalendarDate(event)) ics.downloadICS(ics.generateEventICS(event), `${event.title.replace(/\s+/g, '_')}.ics`);
            }}
            onPackTheme={() => ''}
            eventLink={link}
            readOnly
          />
        ) : (
          <section className="card">
            <div className="empty">
              <span className="empty__icon" aria-hidden="true">📋</span>
              <p className="empty__title">{hash ? 'This event link is damaged' : 'No event open'}</p>
              <p className="empty__text">
                {hash
                  ? 'Part of the link may be missing. Ask the organiser to share it again.'
                  : 'Open an event link from the organiser to see the event.'}
              </p>
            </div>
          </section>
        )}
      </main>

      {timezoneData?.needsConversion && (
        <div className="tz-banner" role="status">
          <div className="tz-banner__panel">
            <span className="tz-banner__icon" aria-hidden="true">⏰</span>
            <span>
              <span className="tz-banner__label">Your local time</span>
              <span className="tz-banner__value">{timezoneData.conversion}</span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
