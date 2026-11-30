/**
 * SnapFlyer RSVP Utility
 * 
 * WhatsApp RSVP with verifiable check-in tags.
 */

import type { EventData, RSVP, RSVPVerification } from '../types.js';

// ============================================================================
// RSVP Generation
// ============================================================================

/**
 * Generate RSVP
 */
export function generateRSVP(
  guestName: string,
  guestCount: number,
  dietaryRestrictions?: string
): RSVP {
  return {
    guestName,
    guestCount,
    dietaryRestrictions,
    timestamp: Date.now(),
    status: 'pending'
  };
}

/**
 * Generate RSVP verification tag
 */
export function generateRSVPVerificationTag(rsvp: RSVP, eventId: string, key: string): string {
  const data = {
    guestName: rsvp.guestName,
    guestCount: rsvp.guestCount,
    timestamp: rsvp.timestamp,
    eventId,
    status: rsvp.status
  };
  
  const json = JSON.stringify(data);
  const encoded = btoa(json);
  
  // Simple checksum
  let checksum = 0;
  for (let i = 0; i < encoded.length; i++) {
    checksum += encoded.charCodeAt(i);
  }
  
  return `#rsvp=${encoded}${checksum.toString(16).padStart(4, '0')}`;
}

/**
 * Verify RSVP tag
 */
export function verifyRSVPTag(tag: string, eventId: string): RSVPVerification | null {
  try {
    if (!tag.startsWith('#rsvp=')) return null;
    
    const encodedPart = tag.substring(6);
    const checksum = encodedPart.substring(encodedPart.length - 4);
    const encoded = encodedPart.substring(0, encodedPart.length - 4);
    
    const json = atob(encoded);
    const data = JSON.parse(json);
    
    // Verify checksum
    let computedChecksum = 0;
    for (let i = 0; i < encoded.length; i++) {
      computedChecksum += encoded.charCodeAt(i);
    }
    
    if (parseInt(checksum, 16) !== computedChecksum) return null;
    
    return {
      valid: true,
      duplicate: false,
      guestName: data.guestName,
      guestCount: data.guestCount,
      timestamp: data.timestamp,
      checkInTag: tag
    };
  } catch {
    return null;
  }
}

// ============================================================================
// WhatsApp Integration
// ============================================================================

/**
 * Generate WhatsApp RSVP message
 */
export function generateWhatsAppRSVPMessage(event: EventData, rsvp: RSVP): string {
  const message = `
*RSVP for ${event.title}*

Name: ${rsvp.guestName}
Guests: ${rsvp.guestCount}
${rsvp.dietaryRestrictions ? `Dietary: ${rsvp.dietaryRestrictions}` : ''}

Please confirm by scanning the QR code or replying to this message.
  `.trim();
  
  return message;
}

/**
 * Parse WhatsApp RSVP message
 */
export function parseWhatsAppRSVP(message: string): RSVP | null {
  try {
    const lines = message.split('\n').filter(l => l.trim());
    const guestNameLine = lines.find(l => l.startsWith('Name:'));
    const guestsLine = lines.find(l => l.startsWith('Guests:'));
    
    if (!guestNameLine || !guestsLine) return null;
    
    const guestName = guestNameLine.substring(6).trim();
    const guestCount = parseInt(guestsLine.substring(8).trim());
    
    if (isNaN(guestCount)) return null;
    
    return {
      guestName,
      guestCount,
      timestamp: Date.now(),
      status: 'pending'
    };
  } catch {
    return null;
  }
}

// ============================================================================
// RSVP Storage
// ============================================================================

/**
 * Store RSVP in localStorage
 */
export function storeRSVP(rsvp: RSVP, eventId: string): void {
  const key = `snapflyer_rsvp_${eventId}`;
  const stored = JSON.parse(localStorage.getItem(key) || '[]');
  stored.push(rsvp);
  localStorage.setItem(key, JSON.stringify(stored));
}

/**
 * Get stored RSVPs for event
 */
export function getStoredRSVPs(eventId: string): RSVP[] {
  const key = `snapflyer_rsvp_${eventId}`;
  return JSON.parse(localStorage.getItem(key) || '[]');
}

/**
 * Clear RSVPs for event
 */
export function clearRSVPs(eventId: string): void {
  const key = `snapflyer_rsvp_${eventId}`;
  localStorage.removeItem(key);
}

// ============================================================================
// Demo RSVPs
// ============================================================================

export const DEMO_RSVPS: RSVP[] = [
  {
    guestName: 'John Doe',
    guestCount: 2,
    timestamp: Date.now() - 3600000,
    status: 'confirmed'
  },
  {
    guestName: 'Jane Smith',
    guestCount: 1,
    timestamp: Date.now() - 7200000,
    status: 'confirmed'
  },
  {
    guestName: 'Bob Johnson',
    guestCount: 3,
    dietaryRestrictions: 'Vegetarian',
    timestamp: Date.now() - 14400000,
    status: 'confirmed'
  }
] as const;
