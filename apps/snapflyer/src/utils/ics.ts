/**
 * SnapFlyer .ics Generator
 * 
 * RFC 5545 byte-accurate calendar file generation with 75-octet folding.
 */

import type { EventData, RSVP } from '../types.js';

// ============================================================================
// RFC 5545 Constants
// ============================================================================

const LINE_LENGTH = 75;  // 75 octets per RFC 5545
const LINE_CONTINUATION = ' ';
const CRLF = '\r\n';

/**
 * Event length used when a flyer gives no end time. RFC 5545 §3.6.1 lets a
 * VEVENT omit DTEND, but then a date-time DTSTART describes an instant with
 * no duration, which Outlook and some Android calendars show as a zero-length
 * or all-day entry. An explicit end keeps every client consistent (FR-1.15).
 */
export const DEFAULT_EVENT_DURATION_MS = 2 * 60 * 60 * 1000;

/**
 * Resolve the end of an event: its own endDate when that is a valid time
 * after the start, otherwise start + DEFAULT_EVENT_DURATION_MS.
 */
export function getEventEnd(event: Pick<EventData, 'date' | 'endDate'>): Date {
  const start = new Date(event.date);
  
  if (event.endDate) {
    const end = new Date(event.endDate);
    if (!Number.isNaN(end.getTime()) && end.getTime() > start.getTime()) {
      return end;
    }
  }
  
  return new Date(start.getTime() + DEFAULT_EVENT_DURATION_MS);
}

// ============================================================================
// Event ICS Generation
// ============================================================================

/**
 * Generate .ics content for an event
 */
export function generateEventICS(event: EventData): string {
  const lines: string[] = [];
  
  // RFC 5545 header
  lines.push('BEGIN:VCALENDAR');
  lines.push('VERSION:2.0');
  lines.push('PRODID:-//Paperbone//SnapFlyer//EN');
  lines.push('CALSCALE:GREGORIAN');
  lines.push('METHOD:PUBLISH');
  
  // Event component
  lines.push('BEGIN:VEVENT');
  lines.push(`UID:${event.id}@paperbone.com`);
  lines.push(`DTSTAMP:${formatDateTimeForICS(new Date())}`);
  lines.push(`DTSTART:${formatDateTimeForICS(new Date(event.date))}`);
  lines.push(`DTEND:${formatDateTimeForICS(getEventEnd(event))}`);
  lines.push(`SUMMARY:${escapeICS(event.title)}`);
  lines.push(`LOCATION:${escapeICS(event.location)}`);
  lines.push(`DESCRIPTION:${escapeICS(event.description)}`);
  
  if (event.price) {
    lines.push(`X-PAPERBONE-PRICE:${formatPrice(event.price, event.currency || 'USD')}`);
  }
  
  lines.push('END:VEVENT');
  
  // RFC 5545 footer
  lines.push('END:VCALENDAR');
  
  // Join with CRLF and fold lines
  return foldLines(lines.join(CRLF));
}

/**
 * Generate .ics for RSVP
 */
export function generateRSVPICS(event: EventData, rsvp: RSVP): string {
  const lines: string[] = [];
  
  lines.push('BEGIN:VCALENDAR');
  lines.push('VERSION:2.0');
  lines.push('PRODID:-//Paperbone//SnapFlyer RSVP//EN');
  lines.push('CALSCALE:GREGORIAN');
  lines.push('METHOD:REQUEST');
  
  lines.push('BEGIN:VEVENT');
  lines.push(`UID:rsvp-${rsvp.guestName}-${event.id}@paperbone.com`);
  lines.push(`DTSTAMP:${formatDateTimeForICS(new Date())}`);
  lines.push(`DTSTART:${formatDateTimeForICS(new Date(event.date))}`);
  lines.push(`DTEND:${formatDateTimeForICS(getEventEnd(event))}`);
  lines.push(`SUMMARY:RSVP: ${escapeICS(event.title)}`);
  lines.push(`DESCRIPTION:RSVP from ${escapeICS(rsvp.guestName)} (${rsvp.guestCount} guest(s))${rsvp.dietaryRestrictions ? '\\nDietary: ' + escapeICS(rsvp.dietaryRestrictions) : ''}`);
  lines.push('END:VEVENT');
  
  lines.push('END:VCALENDAR');
  
  return foldLines(lines.join(CRLF));
}

// ============================================================================
// Line Folding (75 octets)
// ============================================================================

/**
 * Fold lines at 75 octets per RFC 5545 §3.1.
 *
 * Folding is mechanical, not word-aware: a long line is split wherever the
 * octet budget runs out and each continuation begins with a single space,
 * which counts against that continuation's 75 octets. Unfolding removes
 * CRLF + space, so content must be preserved exactly — nothing may be
 * trimmed at a fold point.
 *
 * Length is measured in UTF-8 octets, not UTF-16 code units, and the input is
 * walked by code point so a multi-byte character (₦ is E2 82 A6) is never
 * split across a fold (FR-1.13, FR-1.14).
 */
export function foldLines(content: string): string {
  return content.split(CRLF).map(foldSingleLine).join(CRLF);
}

const encoder = new TextEncoder();

function octetLength(text: string): number {
  return encoder.encode(text).length;
}

function foldSingleLine(line: string): string {
  if (octetLength(line) <= LINE_LENGTH) return line;
  
  const segments: string[] = [];
  let current = '';
  let currentOctets = 0;
  
  // The first segment gets the full budget; continuations give up one octet
  // to the leading space.
  let budget = LINE_LENGTH;
  
  // for..of iterates code points, so surrogate pairs stay intact
  for (const char of line) {
    const charOctets = octetLength(char);
    
    if (currentOctets + charOctets > budget) {
      segments.push(current);
      current = '';
      currentOctets = 0;
      budget = LINE_LENGTH - LINE_CONTINUATION.length;
    }
    
    current += char;
    currentOctets += charOctets;
  }
  
  if (current.length > 0) segments.push(current);
  
  return segments
    .map((segment, i) => (i === 0 ? segment : LINE_CONTINUATION + segment))
    .join(CRLF);
}

// ============================================================================
// ICS Escaping
// ============================================================================

/**
 * Escape special characters for ICS
 * Must handle: \, ;, , followed by newline
 */
export function escapeICS(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/**
 * Unescape ICS text
 */
export function unescapeICS(text: string): string {
  return text
    .replace(/\\n/g, '\n')
    .replace(/\\;/g, ';')
    .replace(/\\,/g, ',')
    .replace(/\\\\/g, '\\');
}

// ============================================================================
// DateTime Formatting
// ============================================================================

/**
 * Format date for ICS (UTC)
 */
export function formatDateTimeForICS(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * Parse ICS datetime string
 */
export function parseICSDateTime(icsString: string): Date | null {
  try {
    // Remove colons and dashes
    const cleaned = icsString.replace(/[-:]/g, '');
    
    // Parse YYYYMMDDTHHMMSSZ
    if (cleaned.length === 16 && cleaned.endsWith('Z')) {
      const year = parseInt(cleaned.substring(0, 4));
      const month = parseInt(cleaned.substring(4, 6)) - 1;
      const day = parseInt(cleaned.substring(6, 8));
      const hour = parseInt(cleaned.substring(9, 11));
      const minute = parseInt(cleaned.substring(11, 13));
      const second = parseInt(cleaned.substring(13, 15));
      
      return new Date(Date.UTC(year, month, day, hour, minute, second));
    }
    
    return null;
  } catch {
    return null;
  }
}

// ============================================================================
// Price Formatting
// ============================================================================

/**
 * Format price for ICS, with full minor units on fractional amounts so
 * $12.50 does not print as $12.5.
 */
function formatPrice(price: number, currency: string = 'USD'): string {
  const symbols: Record<string, string> = {
    USD: '$', NGN: '₦', EUR: '€', GBP: '£', INR: '₹'
  };
  
  const symbol = symbols[currency] ?? currency + ' ';
  const formatted = price.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
    maximumFractionDigits: 2
  });
  return `${symbol}${formatted}`;
}

// ============================================================================
// File Download
// ============================================================================

/**
 * Download .ics file
 */
export function downloadICS(content: string, filename: string = 'event.ics'): void {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ============================================================================
// Demo Data
// ============================================================================

export const DEMO_EVENTS: EventData[] = [
  {
    id: 'demo-concert-1',
    title: 'African Music Festival',
    date: '2026-12-15T18:00:00+01:00',
    endDate: '2026-12-15T23:00:00+01:00',
    timezone: 'Africa/Lagos',
    location: 'Lagos International Convention Centre',
    venuePlusCode: '6FR5CHXQ+M2',
    landmark: 'Near Eko Hotel',
    description: 'Annual celebration of African music and culture featuring top artists from across the continent.',
    colors: ['#0f3460', '#16213e', '#1a1a2e'],
    price: 40,
    currency: 'USD'
  },
  {
    id: 'demo-wedding-1',
    title: 'Birthday Celebration',
    date: '2026-12-20T16:00:00+00:00',
    timezone: 'Europe/London',
    location: 'The Grand Hall',
    venueCoords: { lat: 51.5074, lng: -0.1278 },
    landmark: 'Hyde Park Corner',
    description: 'Join us for a celebration of life and love.',
    colors: ['#e94560', '#0f3460', '#16213e'],
    price: 25000,
    currency: 'NGN'
  }
] as const;
