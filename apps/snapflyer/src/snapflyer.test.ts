/**
 * SnapFlyer Integration Tests
 */

import { describe, it, expect } from 'vitest';
import * as pluscode from './utils/pluscode.js';
import * as ics from './utils/ics.js';
import * as theme from './utils/theme.js';
import * as rsvpUtils from './utils/rsvp.js';
import type { RSVP } from './types.js';

/** jsdom has no 2D canvas unless the native `canvas` package is installed. */
const canvas2dAvailable = (() => {
  try {
    return Boolean(document.createElement('canvas').getContext('2d'));
  } catch {
    return false;
  }
})();

describe('SnapFlyer', () => {
  describe('Plus Code', () => {
    it('should parse valid Plus Code', () => {
      const coords = pluscode.parsePlusCode('6FR5CHXQ+M2');
      expect(coords).not.toBeNull();
      // A 10-digit code names a ~0.000125 degree cell, so the decoded centre
      // sits within half a cell of the coordinates it was generated from.
      const halfCell = pluscode.getPlusCodeResolution('6FR5CHXQ+M2') / 2;
      expect(Math.abs(coords!.lat - 6.4492)).toBeLessThanOrEqual(halfCell);
      expect(Math.abs(coords!.lng - 3.5875)).toBeLessThanOrEqual(halfCell);
    });

    it('should round-trip coordinates through a generated code', () => {
      for (const place of pluscode.DEMO_PLUS_CODES) {
        const generated = pluscode.generatePlusCode(place.lat, place.lng);
        expect(generated).toBe(place.code);

        const decoded = pluscode.parsePlusCode(generated);
        const halfCell = pluscode.getPlusCodeResolution(generated) / 2;
        expect(Math.abs(decoded!.lat - place.lat)).toBeLessThanOrEqual(halfCell);
        expect(Math.abs(decoded!.lng - place.lng)).toBeLessThanOrEqual(halfCell);
      }
    });

    it('should place the separator after the eighth digit', () => {
      expect(pluscode.formatPlusCode('6FR5CHXQM2')).toBe('6FR5CHXQ+M2');
      expect(pluscode.generatePlusCode(6.4492, 3.5875)).toMatch(/^[^+]{8}\+[^+]{2}$/);
    });

    it('should validate Plus Code format', () => {
      expect(pluscode.isValidPlusCode('6FR5CHXQ+M2')).toBe(true);
      expect(pluscode.isValidPlusCode('invalid')).toBe(false);
      // Latitude spans 180 degrees, so a first digit above index 8 is invalid
      expect(pluscode.isValidPlusCode('XFR5CHXQ+M2')).toBe(false);
    });

    it('should build map links that drop a pin on the venue (FR-1.3)', () => {
      const code = '6FR5CHXQ+M2';
      const coords = pluscode.parsePlusCode(code)!;

      const google = new URL(pluscode.getGoogleMapsUrl(code));
      expect(google.origin + google.pathname).toBe('https://www.google.com/maps/search/');
      expect(google.searchParams.get('api')).toBe('1');
      expect(google.searchParams.get('query')).toBe(code);

      // Apple Maps only pins when q accompanies an explicit ll
      const apple = new URL(pluscode.getAppleMapsUrl(code, 'Co-Creation Hub, Lagos'));
      expect(apple.hostname).toBe('maps.apple.com');
      const [lat, lng] = apple.searchParams.get('ll')!.split(',').map(Number);
      expect(lat).toBeCloseTo(coords.lat, 6);
      expect(lng).toBeCloseTo(coords.lng, 6);
      expect(apple.searchParams.get('q')).toBe('Co-Creation Hub, Lagos');
      expect(new URL(pluscode.getAppleMapsUrl(code)).searchParams.get('q')).toBe(code);

      const osm = new URL(pluscode.getOSMUrl(code));
      expect(osm.hostname).toBe('www.openstreetmap.org');
      expect(Number(osm.searchParams.get('mlat'))).toBeCloseTo(coords.lat, 6);
      expect(Number(osm.searchParams.get('mlon'))).toBeCloseTo(coords.lng, 6);
      expect(osm.hash).toMatch(/^#map=18\/6\.44\d+\/3\.58\d+$/);
    });

    it('should not build coordinate links for an invalid code', () => {
      expect(pluscode.getAppleMapsUrl('nope')).toBe('');
      expect(pluscode.getOSMUrl('nope')).toBe('');
    });
  });

  describe('ICS Generation', () => {
    const baseEvent = {
      id: 'test-event',
      title: 'Test Event',
      date: '2026-12-15T18:00:00+01:00',
      timezone: 'Africa/Lagos',
      location: 'Lagos',
      landmark: 'Near Eko Hotel',
      description: 'Test description',
      colors: ['#000', '#fff'],
      venuePlusCode: '6FR5CHXQ+M2'
    };

    /** Value of a property in an .ics body, after unfolding. */
    function icsProperty(content: string, name: string): string | undefined {
      const unfolded = content.replace(/\r\n[ \t]/g, '');
      const line = unfolded.split('\r\n').find(l => l.startsWith(`${name}:`));
      return line?.substring(name.length + 1);
    }

    it('should generate valid .ics content', () => {
      const icsContent = ics.generateEventICS(baseEvent);

      expect(icsContent).toContain('BEGIN:VCALENDAR');
      expect(icsContent).toContain('BEGIN:VEVENT');
      expect(icsContent).toContain('SUMMARY:');
    });

    it('should end a 6 PM Lagos event at 8 PM by default (FR-1.15)', () => {
      const icsContent = ics.generateEventICS(baseEvent);

      // 18:00 at UTC+1 is 17:00Z; two hours later is 19:00Z
      expect(icsProperty(icsContent, 'DTSTART')).toBe('20261215T170000Z');
      expect(icsProperty(icsContent, 'DTEND')).toBe('20261215T190000Z');
      expect(ics.DEFAULT_EVENT_DURATION_MS).toBe(2 * 60 * 60 * 1000);
    });

    it('should place DTEND after DTSTART inside the VEVENT', () => {
      const lines = ics.generateEventICS(baseEvent).split('\r\n');
      const begin = lines.indexOf('BEGIN:VEVENT');
      const end = lines.indexOf('END:VEVENT');
      const start = lines.findIndex(l => l.startsWith('DTSTART:'));
      const stop = lines.findIndex(l => l.startsWith('DTEND:'));

      expect(start).toBeGreaterThan(begin);
      expect(stop).toBeGreaterThan(start);
      expect(stop).toBeLessThan(end);
    });

    it('should use an explicit end time when the flyer gives one', () => {
      const icsContent = ics.generateEventICS({ ...baseEvent, endDate: '2026-12-15T23:30:00+01:00' });
      expect(icsProperty(icsContent, 'DTEND')).toBe('20261215T223000Z');
    });

    it('should fall back to 2 hours when the end time is unusable', () => {
      for (const endDate of ['not a date', '2026-12-15T17:00:00+01:00', baseEvent.date]) {
        const icsContent = ics.generateEventICS({ ...baseEvent, endDate });
        expect(icsProperty(icsContent, 'DTEND')).toBe('20261215T190000Z');
      }
    });

    it('should give RSVP calendar entries an end time too', () => {
      const icsContent = ics.generateRSVPICS(baseEvent, {
        guestName: 'Ada Lovelace',
        guestCount: 2,
        timestamp: Date.now(),
        status: 'pending'
      });
      expect(icsProperty(icsContent, 'DTEND')).toBe('20261215T190000Z');
    });

    it('should list the ticket price in dollars', () => {
      const icsContent = ics.generateEventICS({ ...baseEvent, price: 12.5, currency: 'USD' });
      expect(icsProperty(icsContent, 'X-PAPERBONE-PRICE')).toBe('$12.50');

      const defaulted = ics.generateEventICS({ ...baseEvent, price: 25 });
      expect(icsProperty(defaulted, 'X-PAPERBONE-PRICE')).toBe('$25');
    });

    it('should list a naira ticket price in naira', () => {
      const icsContent = ics.generateEventICS({ ...baseEvent, price: 2500, currency: 'NGN' });
      expect(icsProperty(icsContent, 'X-PAPERBONE-PRICE')).toBe('₦2,500');
    });

    it('should fold lines at 75 octets', () => {
      const longText = 'A'.repeat(150);
      const icsContent = ics.generateEventICS({
        id: 'test-event',
        title: 'Test',
        date: '2026-12-15T18:00:00+01:00',
        timezone: 'Africa/Lagos',
        location: 'Lagos',
        landmark: 'Near Eko Hotel',
        description: longText,
        colors: ['#000', '#fff'],
        venuePlusCode: '6FR5CHXQ+M2'
      });

      // Continuation lines start with a space (RFC 5545 line folding)
      expect(icsContent).toContain('\r\n ');

      // No line may exceed 75 octets
      for (const line of icsContent.split('\r\n')) {
        expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
      }
    });

    it('should never split a multi-byte character across a fold', () => {
      // ₦ is three bytes (E2 82 A6); a naive 75-character fold would cut it
      const icsContent = ics.generateEventICS({
        id: 'naira-event',
        title: 'Party',
        date: '2026-12-15T18:00:00+01:00',
        timezone: 'Africa/Lagos',
        location: 'Lagos',
        landmark: 'Near Eko Hotel',
        description: `Gate fee ${'₦'.repeat(60)}`,
        colors: ['#000'],
        venuePlusCode: '6FR5CHXQ+M2'
      });

      // Unfold, then confirm every naira sign survived intact
      const unfolded = icsContent.replace(/\r\n[ \t]/g, '');
      expect(unfolded).toContain('₦'.repeat(60));
      expect(icsContent).not.toContain('\uFFFD');
    });
  });

  describe('Theme Extraction', () => {
    it('should round-trip a theme through the URL fragment', () => {
      const packed = theme.packThemeIntoURL({
        colors: ['#e879f9', '#7c3aed', '#fb923c'],
        background: '#190b26',
        foreground: '#fdf4ff'
      });

      expect(packed).toMatch(/^#s=/);

      const unpacked = theme.extractThemeFromURL(packed);
      expect(unpacked).not.toBeNull();
      expect(unpacked!.colors).toEqual(['#e879f9', '#7c3aed', '#fb923c']);
      expect(unpacked!.background).toBe('#190b26');
      expect(unpacked!.foreground).toBe('#fdf4ff');
    });

    it('should reject a fragment that is not a packed theme', () => {
      expect(theme.extractThemeFromURL('#nope')).toBeNull();
      expect(theme.extractThemeFromURL('#s=not-base64!!')).toBeNull();
    });

    it('should pick accents that stand out from the dominant background', () => {
      // Extractor order: dominant first, so colors[0] is the background
      const accents = theme.pickAccents({
        colors: ['#1e1b4b', '#7c3aed', '#db2777'],
        background: '#1e1b4b',
        foreground: '#ffffff'
      });
      expect(accents).toEqual({ primary: '#7c3aed', secondary: '#db2777' });
    });

    it('should skip palette colours too close to the background', () => {
      // #22205a is a near-twin of the navy background; it must not be a button
      const accents = theme.pickAccents({
        colors: ['#1e1b4b', '#22205a', '#fbbf24'],
        background: '#1e1b4b',
        foreground: '#ffffff'
      });
      expect(accents.primary).toBe('#fbbf24');
      expect(accents.secondary).toBe('#fbbf24');
    });

    it('should fall back to the foreground for a one-colour flyer', () => {
      const accents = theme.pickAccents({ colors: ['#fef9c3'], background: '#fef9c3', foreground: '#1c1917' });
      expect(accents).toEqual({ primary: '#1c1917', secondary: '#1c1917' });
    });

    it.skipIf(!canvas2dAvailable)('should extract theme data from a canvas', async () => {
      const mockCanvas = document.createElement('canvas');
      mockCanvas.width = 64;
      mockCanvas.height = 64;
      const ctx = mockCanvas.getContext('2d');
      ctx?.fillRect(0, 0, 64, 64);

      const themeData = await theme.extractThemeFromImage(mockCanvas);

      expect(themeData).toBeDefined();
      expect(themeData.colors.length).toBeGreaterThan(0);
      expect(themeData.background).toBeDefined();
      expect(themeData.foreground).toBeDefined();
    });
  });

  describe('RSVP Verification', () => {
    it('should generate valid RSVP tag', () => {
      const guest: RSVP = {
        guestName: 'John Doe',
        guestCount: 2,
        timestamp: Date.now(),
        status: 'pending'
      };

      const tag = rsvpUtils.generateRSVPVerificationTag(guest, 'event-1', 'key');
      expect(tag).toContain('#rsvp=');
    });

    it('should round-trip a tag back to the guest', () => {
      const guest: RSVP = {
        guestName: 'Ada Lovelace',
        guestCount: 3,
        timestamp: Date.now(),
        status: 'pending'
      };

      const tag = rsvpUtils.generateRSVPVerificationTag(guest, 'event-1', 'key');
      const verified = rsvpUtils.verifyRSVPTag(tag, 'event-1');

      expect(verified).not.toBeNull();
      expect(verified!.guestName).toBe('Ada Lovelace');
      expect(verified!.guestCount).toBe(3);
    });
  });
});
