/**
 * The shared schedule, served on the viewer origin (snapdose-view.pages.dev). It reads the medicines from
 * the #d= fragment and works out the times with the same tested rules as the studio. Read-only: no
 * scanning, editing, storage or re-sharing.
 */

import { useEffect, useState } from 'react';
import { Shell } from './Shell.tsx';
import { SchedulePage } from './SchedulePage.tsx';
import * as share from './utils/share.js';
import './styles.css';

export function ScheduleViewer() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const shared = hash ? share.parseScheduleLink(hash) : null;

  return (
    <Shell tag="Shared schedule">
      {shared ? (
        <SchedulePage meds={shared.meds} start={shared.start} readOnly />
      ) : (
        <section className="card">
          <div className="empty">
            <p className="empty__title">{hash ? 'This schedule link is damaged' : 'No schedule open'}</p>
            <p className="empty__text">
              {hash
                ? 'Part of the link may be missing. Ask the person who shared it to send it again.'
                : 'Open a schedule link that was shared with you.'}
            </p>
          </div>
        </section>
      )}
    </Shell>
  );
}