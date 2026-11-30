/**
 * SnapShop Currency Parser Tests
 */

import { describe, it, expect } from 'vitest';
import * as currency from './utils/currency.js';

describe('Currency Parser', () => {
  describe('parsePrice', () => {
    it('should parse plain numbers', () => {
      expect(currency.parsePrice('1000')).toBe(1000);
      expect(currency.parsePrice('2500.50')).toBe(2500.5);
    });

    it('should parse shorthand k/m', () => {
      expect(currency.parsePrice('2.5k')).toBe(2500);
      expect(currency.parsePrice('1.2m')).toBe(1200000);
      expect(currency.parsePrice('100k')).toBe(100000);
    });

    it('should parse European format', () => {
      expect(currency.parsePrice('2.500,00')).toBe(2500);
      expect(currency.parsePrice('1.000.000,50')).toBe(1000000.5);
    });

    it('should handle /- (free)', () => {
      expect(currency.parsePrice('/-')).toBe(0);
    });

    it('should parse currency symbols', () => {
      expect(currency.parsePrice('₦2500')).toBe(2500);
      expect(currency.parsePrice('$1000')).toBe(1000);
    });

    it('should handle # prefix for NGN only', () => {
      // # with k multiplier works for USD
      expect(currency.parsePrice('#2.5k', 'USD')).toBe(2500);
      // # alone is NGN only
      expect(currency.parsePrice('#2500', 'NGN')).toBe(2500);
      expect(currency.parsePrice('#2500', 'USD')).toBeNull(); // Should reject
    });

    it('should handle empty string', () => {
      expect(currency.parsePrice('')).toBeNull();
    });
  });

  describe('formatPrice', () => {
    it('should format with currency symbols', () => {
      expect(currency.formatPrice(2500, 'NGN')).toBe('₦2,500');
      expect(currency.formatPrice(1000, 'USD')).toBe('$1,000');
    });

    it('should respect minor units', () => {
      expect(currency.formatPrice(1000, 'JPY')).toBe('JPY 1,000'); // 0 decimals
      expect(currency.formatPrice(1000.5, 'USD')).toBe('$1,000.50'); // 2 decimals
    });
  });

  describe('extractCurrency', () => {
    it('should extract currency symbols', () => {
      expect(currency.extractCurrency('₦2500')).toBe('NGN');
      expect(currency.extractCurrency('$1000')).toBe('USD');
    });
  });

  describe('parsePriceList', () => {
    it('should parse multiple items', () => {
      const text = `Jollof Rice - ₦2500
Chicken - ₦3500
Sauce - ₦1200`;

      const items = currency.parsePriceList(text, 'NGN');
      
      expect(items.length).toBe(3);
      expect(items[0].name).toBe('Jollof Rice');
      expect(items[0].price).toBe(2500);
    });
  });
});
