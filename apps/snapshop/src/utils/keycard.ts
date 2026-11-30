/**
 * SnapShop Key Card Utility
 * 
 * Generate and display key cards for offline key transfer.
 */

import type { KeyCardState } from '../types.js';

/**
 * Generate key card HTML for printing
 */
export function generateKeyCardHTML(keyHex: string, title: string = 'Shop Attendant Key'): string {
  const card = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <style>
    /* Printed artefact: 9:16 card, ink on paper, stitched edge.
       Sized in mm so it prints true at any DPI. */
    * { margin: 0; padding: 0; box-sizing: border-box; }

    :root {
      --ink: #11201b;
      --ink-soft: #4c5f58;
      --emerald: #047857;
      --paper: #ffffff;
    }

    @page { margin: 12mm; }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto,
        'Helvetica Neue', Arial, sans-serif;
      background: #eceae3;
      color: var(--ink);
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding: 24px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    /* 9:16 portrait card */
    .key-card {
      position: relative;
      width: 76mm;
      height: 135mm;
      padding: 9mm 8mm;
      background: var(--paper);
      border: 1.2mm solid var(--ink);
      border-radius: 3mm;
      display: flex;
      flex-direction: column;
    }

    /* The stitch: a dashed thread just inside the ink border */
    .key-card::after {
      content: "";
      position: absolute;
      inset: 2.4mm;
      border: 0.4mm dashed var(--ink-soft);
      border-radius: 1.8mm;
      pointer-events: none;
    }

    .head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 4mm;
      padding-bottom: 3mm;
      border-bottom: 0.4mm solid var(--ink);
    }

    .head__title {
      font-size: 9pt;
      font-weight: 800;
      letter-spacing: 0.18em;
      text-transform: uppercase;
    }

    .head__brand {
      font-size: 7.5pt;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--emerald);
    }

    .label {
      margin-top: 6mm;
      font-size: 7pt;
      font-weight: 800;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--ink-soft);
    }

    /* Key hex must stay byte-exact — generous tracking, no reformatting */
    .key-value {
      margin-top: 2mm;
      padding: 3mm;
      border: 0.4mm solid var(--ink-soft);
      border-radius: 1.5mm;
      background: #fbfaf6;
      font-family: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace;
      font-size: 11pt;
      font-weight: 600;
      line-height: 1.75;
      letter-spacing: 0.1em;
      word-break: break-all;
    }

    /* QR plate with the decorative border the poster spec calls for */
    .qr-plate {
      margin: 6mm auto 0;
      width: 46mm;
      height: 46mm;
      padding: 2.5mm;
      border: 0.5mm solid var(--ink);
      border-radius: 2mm;
      background:
        repeating-linear-gradient(45deg, var(--ink) 0 1.1mm, transparent 1.1mm 2.6mm)
        border-box;
    }

    .qr-plate__inner {
      width: 100%;
      height: 100%;
      background: var(--paper);
      border: 0.4mm solid var(--ink);
      border-radius: 1mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 1.5mm;
      text-align: center;
      padding: 3mm;
    }

    .qr-plate__icon { font-size: 15pt; }

    .qr-plate__text {
      font-size: 7pt;
      line-height: 1.4;
      font-weight: 600;
      color: var(--ink-soft);
    }

    .spacer { flex: 1 1 auto; }

    .foot {
      padding-top: 3mm;
      border-top: 0.4mm solid var(--ink-soft);
      font-size: 7pt;
      line-height: 1.5;
      color: var(--ink-soft);
    }

    .foot strong { color: var(--ink); }

    @media print {
      body { background: #fff; padding: 0; }
      .key-card { border-radius: 0; }
    }
  </style>
</head>
<body>
  <div class="key-card">
    <div class="head">
      <span class="head__title">Staff Key Card</span>
      <span class="head__brand">SnapShop</span>
    </div>

    <p class="label">Key hex — type this on the second phone</p>
    <p class="key-value">${keyHex}</p>

    <div class="qr-plate">
      <div class="qr-plate__inner">
        <span class="qr-plate__icon">▣</span>
        <span class="qr-plate__text">Scan to import key<br>or type it above</span>
      </div>
    </div>

    <div class="spacer"></div>

    <p class="foot">
      Scan this card with SnapShop to put a second attendant on the same signing key.
      <strong>Keep it behind the counter</strong> — anyone holding it can sign prices.
    </p>
  </div>
</body>
</html>
`;
  
  return card;
}

/**
 * Generate key card data string for sharing
 */
export function generateKeyCardString(keyHex: string): string {
  return `#k=${btoa(keyHex)}${calculateChecksum(keyHex)}`;
}

/**
 * Calculate checksum for key
 */
function calculateChecksum(keyHex: string): string {
  let hash = 0;
  for (let i = 0; i < keyHex.length; i++) {
    const char = keyHex.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16).padStart(8, '0');
}

/**
 * Extract key from key card string
 */
export function extractKeyFromCard(cardString: string): string | null {
  try {
    if (!cardString.startsWith('#k=')) return null;
    
    const encodedPart = cardString.substring(3);
    const checksum = encodedPart.substring(encodedPart.length - 8);
    const encoded = encodedPart.substring(0, encodedPart.length - 8);
    
    const keyHex = atob(encoded);
    const expectedChecksum = calculateChecksum(keyHex);
    
    if (checksum !== expectedChecksum) return null;
    
    return keyHex;
  } catch {
    return null;
  }
}

/**
 * Validate key card string
 */
export function validateKeyCardString(cardString: string): boolean {
  return extractKeyFromCard(cardString) !== null;
}

// ============================================================================
// Demo Key Cards
// ============================================================================

export const DEMO_KEY_CARDS = [
  {
    name: 'Shop Attendant 1',
    keyHex: 'a1b2c3d4e5f678901234567890abcdef',
    cardString: generateKeyCardString('a1b2c3d4e5f678901234567890abcdef')
  },
  {
    name: 'Shop Attendant 2',
    keyHex: 'fedcba0987654321fedcba0987654321',
    cardString: generateKeyCardString('fedcba0987654321fedcba0987654321')
  }
] as const;
