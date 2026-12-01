/** The header and the medical disclaimer, shared by the studio and the viewer so every screen has both. */

import type { ReactNode } from 'react';

export const DISCLAIMER =
  'A reading aid, not medical advice. Check every medicine and dose against the label, and with your ' +
  'pharmacist or doctor, before you follow this schedule.';

export function Shell({ tag, children }: { tag: string; children: ReactNode }) {
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand__mark" aria-hidden="true">💊</span>
        <span className="brand__text">
          <span className="brand__name">SnapDose</span>
          <span className="brand__tag">{tag}</span>
        </span>
      </header>
      <p className="disclaimer" role="note">{DISCLAIMER}</p>
      <main className="main">{children}</main>
    </div>
  );
}
