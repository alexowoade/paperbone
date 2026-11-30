/**
 * SnapFlyer Integration Tests
 */

import { describe, it, expect } from 'vitest';
import * as pluscode from './utils/pluscode.js';
import * as ics from './utils/ics.js';
import * as theme from './utils/theme.js';

describe('SnapFlyer', () => {
  describe('Plus Code', () => {
    it('should parse valid Plus Code', () => {
      const coords = pluscode.parsePlusCode('8FVC9G8F+V8');
      expect(coords).not.toBeNull();
      expect(coords?.lat).toBeCloseTo(6.4492, 4);
      expect(coords?.lng).toBeCloseTo(3.5875, 4);
    });

    it('should validate Plus Code format', () => {
      expect(pluscode.isValidPlusCode('8FVC9G8F+V8')).toBe(true);
      expect(pluscode.isValidPlusCode('invalid')).toBe(false);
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
        venuePlusCode: '8FVC9G8F+V8'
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
        venuePlusCode: '8FVC9G8F+V8'
      });

      // Check that lines are properly folded
      expect(icsContent).toContain('\r\n ');
    });
  });

  describe('Theme Extraction', () => {
    it('should extract theme data', async () => {
      // Mock image for testing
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
      const rsvp = {
        guestName: 'John Doe',
        guestCount: 2,
        timestamp: Date.now(),
        status: 'pending'
      };

      const tag = rsvp.generateRSVPVerificationTag?.(rsvp, 'event-1', 'key');
      expect(tag).toContain('#rsvp=');
    });
  });
});
