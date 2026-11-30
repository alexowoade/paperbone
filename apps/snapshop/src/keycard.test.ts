/**
 * SnapShop Key Card Tests
 */

import { describe, it, expect } from 'vitest';
import * as keycard from './utils/keycard.js';

describe('Key Card Generation', () => {
  describe('generateKeyCardString', () => {
    it('should generate valid key card string', () => {
      const keyHex = 'a1b2c3d4e5f678901234567890abcdef';
      const card = keycard.generateKeyCardString(keyHex);
      
      expect(card).toMatch(/^#k=/);
      expect(card.length).toBeGreaterThan(10);
    });
  });

  describe('extractKeyFromCard', () => {
    it('should extract key from valid card', () => {
      const keyHex = 'a1b2c3d4e5f678901234567890abcdef';
      const card = keycard.generateKeyCardString(keyHex);
      const extracted = keycard.extractKeyFromCard(card);
      
      expect(extracted).toBe(keyHex);
    });

    it('should return null for invalid card', () => {
      expect(keycard.extractKeyFromCard('#k=invalid')).toBeNull();
      expect(keycard.extractKeyFromCard('invalid')).toBeNull();
    });
  });

  describe('validateKeyCardString', () => {
    it('should validate key card', () => {
      const keyHex = 'a1b2c3d4e5f678901234567890abcdef';
      const card = keycard.generateKeyCardString(keyHex);
      
      expect(keycard.validateKeyCardString(card)).toBe(true);
      expect(keycard.validateKeyCardString('invalid')).toBe(false);
    });
  });
});

describe('Key Card HTML', () => {
  describe('generateKeyCardHTML', () => {
    it('should generate printable HTML', () => {
      const keyHex = 'a1b2c3d4e5f678901234567890abcdef';
      const html = keycard.generateKeyCardHTML(keyHex, 'Test Key');
      
      // The heading is uppercased by CSS, so match the text case-insensitively
      expect(html).toMatch(/staff key card/i);
      expect(html).toContain(keyHex);
    });
  });
});
