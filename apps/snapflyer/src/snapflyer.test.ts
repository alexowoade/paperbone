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

    it('should build map links that carry the location', () => {
      const code = '6FR5CHXQ+M2';
      expect(pluscode.getGoogleMapsUrl(code)).toContain(encodeURIComponent(code));
      expect(pluscode.getAppleMapsUrl(code)).toMatch(/^https:\/\/maps\.apple\.com\/\?ll=6\.44/);
      expect(pluscode.getOSMUrl(code)).toMatch(/mlat=6\.44/);
    });
  });

  describe('ICS Generation', () => {
    it('should generate valid .ics content', () => {
      const icsContent = ics.generateEventICS({
        id: 'test-event',
        title: 'Test Event',
        date: '2026-12-15T18:00:00+01:00',
        timezone: 'Africa/Lagos',
        location: 'Lagos',
        landmark: 'Near Eko Hotel',
        description: 'Test description',
        colors: ['#000', '#fff'],
        venuePlusCode: '6FR5CHXQ+M2'
      });

      expect(icsContent).toContain('BEGIN:VCALENDAR');
      expect(icsContent).toContain('BEGIN:VEVENT');
      expect(icsContent).toContain('SUMMARY:');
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
