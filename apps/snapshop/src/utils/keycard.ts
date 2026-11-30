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
<html>
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: monospace; background: #fff; padding: 40px; }
    .key-card {
      width: 350px;
      height: 210px;
      border: 5px solid #1a1a2e;
      background: #fff;
      padding: 20px;
      position: relative;
    }
    .key-card::before {
      content: "STAFF KEY CARD";
      position: absolute;
      top: 10px;
      left: 50%;
      transform: translateX(-50%);
      font-weight: bold;
      color: #1a1a2e;
    }
    .key-label { font-size: 12px; color: #666; margin-bottom: 5px; }
    .key-value { font-size: 16px; word-break: break-all; margin-bottom: 20px; }
    .qr-placeholder {
      width: 120px;
      height: 120px;
      background: #000;
      margin: 0 auto;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      color: #fff;
      text-align: center;
    }
    .scan-hint {
      margin-top: 20px;
      text-align: center;
      font-size: 10px;
      color: #666;
    }
  </style>
</head>
<body>
  <div class="key-card">
    <div class="key-label">KEY (copy this to phone)</div>
    <div class="key-value">${keyHex}</div>
    
    <div class="qr-placeholder">
      Scan to import key<br>
      Or type manually
    </div>
    
    <div class="scan-hint">
      Scan this card with SnapShop to sync keys
    </div>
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
