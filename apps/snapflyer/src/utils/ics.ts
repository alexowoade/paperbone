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
  lines.push(`SUMMARY:${escapeICS(event.title)}`);
  lines.push(`LOCATION:${escapeICS(event.location)}`);
  lines.push(`DESCRIPTION:${escapeICS(event.description)}`);
  
  if (event.price) {
    lines.push(`PRICE:${formatPrice(event.price, event.currency || 'NGN')}`);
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
 * Fold lines at 75 octets per RFC 5545
 */
export function foldLines(content: string): string {
  const lines = content.split('\n');
  const folded: string[] = [];
  
  for (const line of lines) {
    if (line.length <= LINE_LENGTH) {
      folded.push(line);
      continue;
    }
    
    // Fold long lines
    let currentLine = line;
    while (currentLine.length > LINE_LENGTH) {
      // Find a safe fold point (prefer spaces)
      let foldPoint = LINE_LENGTH;
      
      // Look for space before limit
      while (foldPoint > 0 && currentLine[foldPoint] !== ' ' && currentLine[foldPoint] !== ',') {
        foldPoint--;
      }
      
      if (foldPoint > 0) {
        // Found a fold point
        folded.push(currentLine.substring(0, foldPoint) + CRLF + LINE_CONTINUATION);
        currentLine = currentLine.substring(foldPoint).trimStart();
      } else {
        // No space found, hard break
        folded.push(currentLine.substring(0, LINE_LENGTH) + CRLF + LINE_CONTINUATION);
        currentLine = currentLine.substring(LINE_LENGTH);
      }
    }
    
    if (currentLine.length > 0) {
      folded.push(currentLine);
    }
  }
  
  return folded.join('\n');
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
 * Format price for ICS
 */
function formatPrice(price: number, currency: string = 'NGN'): string {
  const symbols: Record<string, string> = {
    NGN: '₦', USD: '$', EUR: '€', GBP: '£', INR: '₹'
  };
  
  const symbol = symbols[currency] ?? currency + ' ';
  return `${symbol}${price.toLocaleString()}`;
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
    timezone: 'Africa/Lagos',
    location: 'Lagos International Convention Centre',
    venuePlusCode: '8FVC9G8F+V8',
    landmark: 'Near Eko Hotel',
    description: 'Annual celebration of African music and culture featuring top artists from across the continent.',
    colors: ['#0f3460', '#16213e', '#1a1a2e'],
    price: 15000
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
    price: 50000
  }
] as const;
