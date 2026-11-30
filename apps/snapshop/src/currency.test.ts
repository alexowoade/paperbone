/**
 * SnapShop Currency Parser Tests
 *
 * US dollars are the primary examples; naira cases cover the # shorthand and
 * the three-byte ₦ symbol.
 */

import { describe, it, expect } from 'vitest';
import * as currency from './utils/currency.js';

describe('Currency Parser', () => {
  describe('parsePrice', () => {
    it('should parse plain numbers', () => {
      expect(currency.parsePrice('12.50')).toBe(12.5);
      expect(currency.parsePrice('1000')).toBe(1000);
    });

    it('should parse dollar prices', () => {
      expect(currency.parsePrice('$12.50', 'USD')).toBe(12.5);
      expect(currency.parsePrice('$1,250.00', 'USD')).toBe(1250);
      expect(currency.parsePrice('US$12.50', 'USD')).toBe(12.5);
      expect(currency.parsePrice('USD12.50', 'USD')).toBe(12.5);
    });

    it('should parse shorthand k/m', () => {
      expect(currency.parsePrice('$2.5k', 'USD')).toBe(2500);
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

    it('should parse naira prices', () => {
      expect(currency.parsePrice('₦2,500', 'NGN')).toBe(2500);
      expect(currency.parsePrice('NGN2500', 'NGN')).toBe(2500);
    });

    it('should guard the # prefix on a dollar menu', () => {
      // "#2 Combo" on a USD menu is an item number, not a price
      expect(currency.parsePrice('#2500', 'USD')).toBeNull();
      // # with a k multiplier is unambiguous naira shorthand
      expect(currency.parsePrice('#2.5k', 'USD')).toBe(2500);
      // A naira store reads # as naira
      expect(currency.parsePrice('#2500', 'NGN')).toBe(2500);
    });

    it('should default to a US dollar store', () => {
      expect(currency.DEFAULT_CURRENCY).toBe('USD');
      expect(currency.parsePrice('#2500')).toBeNull();
    });

    it('should handle empty string', () => {
      expect(currency.parsePrice('')).toBeNull();
    });
  });

  describe('formatPrice', () => {
    it('should format dollars', () => {
      expect(currency.formatPrice(12.5, 'USD')).toBe('$12.50');
      expect(currency.formatPrice(1000, 'USD')).toBe('$1,000');
      expect(currency.formatPrice(12.5)).toBe('$12.50');
    });

    it('should format naira', () => {
      expect(currency.formatPrice(2500, 'NGN')).toBe('₦2,500');
    });

    it('should respect minor units', () => {
      expect(currency.formatPrice(1000.5, 'USD')).toBe('$1,000.50'); // 2 decimals
      expect(currency.formatPrice(1000, 'JPY')).toBe('JPY 1,000'); // 0 decimals
    });
  });

  describe('extractCurrency', () => {
    it('should detect US dollars', () => {
      expect(currency.extractCurrency('$12.50')).toBe('USD');
      expect(currency.extractCurrency('US$12.50')).toBe('USD');
    });

    it('should not mistake other dollar currencies for US dollars', () => {
      expect(currency.extractCurrency('R$10')).toBe('BRL');
      expect(currency.extractCurrency('C$12')).toBe('CAD');
      expect(currency.extractCurrency('A$9')).toBe('AUD');
    });

    it('should detect naira', () => {
      expect(currency.extractCurrency('₦2,500')).toBe('NGN');
    });

    it('should fall back to US dollars', () => {
      expect(currency.extractCurrency('no currency here')).toBe('USD');
    });
  });

  describe('parsePriceList', () => {
    it('should parse a dollar price list', () => {
      const text = `Jollof Rice - $12.50
Chicken - $9
T-Shirt - $18`;

      const items = currency.parsePriceList(text, 'USD');

      expect(items.map(i => [i.name, i.price])).toEqual([
        ['Jollof Rice', 12.5],
        ['Chicken', 9],
        ['T-Shirt', 18]
      ]);
    });

    it('should keep decimal points while still reading dot leaders', () => {
      const text = `Plantain ..... $4.50
Moi Moi 3.50
Sauce.......1.5`;

      const items = currency.parsePriceList(text, 'USD');

      expect(items.map(i => [i.name, i.price])).toEqual([
        ['Plantain', 4.5],
        ['Moi Moi', 3.5],
        ['Sauce', 1.5]
      ]);
    });

    it('should parse a naira price list', () => {
      const text = `Jollof Rice - ₦2500
Chicken - ₦3500`;

      const items = currency.parsePriceList(text, 'NGN');

      expect(items.length).toBe(2);
      expect(items[0].price).toBe(2500);
    });
  });
});
