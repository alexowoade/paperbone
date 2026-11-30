/**
 * SnapShop Order Verification Tests
 */

import { describe, it, expect } from 'vitest';
import * as priceLock from './utils/price-lock.js';
import type { Order, PriceListItem } from './types.js';

const KEY = 'a1b2c3d4e5f678901234567890abcdef';

function usdOrder(items: Order['items']): Order {
  return {
    id: 'test-order',
    timestamp: 1_800_000_000_000,
    items,
    total: items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    currency: 'USD'
  };
}

const usdCatalog: PriceListItem[] = [
  { id: '1', name: 'Item 1', price: 10, currency: 'USD', confidence: 0.9 },
  { id: '2', name: 'Item 2', price: 20, currency: 'USD', confidence: 0.9 }
];

describe('Order Verification', () => {
  describe('verifyOrderWithExactDiff', () => {
    it('should verify matching order', () => {
      const order = usdOrder([
        { name: 'Item 1', price: 10, quantity: 2 },
        { name: 'Item 2', price: 20, quantity: 1 }
      ]);

      const verification = priceLock.verifyOrderWithExactDiff(order, usdCatalog);
      
      expect(verification.valid).toBe(true);
      expect(verification.discrepancies.length).toBe(0);
    });

    it('should detect price mismatch', () => {
      const order = usdOrder([
        { name: 'Item 1', price: 15, quantity: 2 } // Tampered!
      ]);

      const verification = priceLock.verifyOrderWithExactDiff(order, usdCatalog);
      
      expect(verification.valid).toBe(false);
      expect(verification.discrepancies.length).toBe(1);
      expect(verification.discrepancies[0].line).toBe(1);
      expect(verification.discrepancies[0].published).toBe('$10');
      expect(verification.discrepancies[0].order).toBe('2x Item 1 @ $15');
    });

    it('should report cents in a dollar mismatch', () => {
      const catalog: PriceListItem[] = [
        { id: '1', name: 'Jollof Rice', price: 12.5, currency: 'USD', confidence: 0.95 }
      ];
      const order = usdOrder([{ name: 'Jollof Rice', price: 10, quantity: 2 }]);

      const verification = priceLock.verifyOrderWithExactDiff(order, catalog);

      expect(verification.discrepancies[0].published).toBe('$12.50');
      expect(verification.discrepancies[0].order).toBe('2x Jollof Rice @ $10');
    });

    it('should report naira mismatches in naira', () => {
      const catalog: PriceListItem[] = [
        { id: '1', name: 'Jollof Rice', price: 2500, currency: 'NGN', confidence: 0.95 }
      ];
      const order: Order = {
        id: 'naira-order',
        timestamp: 1_800_000_000_000,
        items: [{ name: 'Jollof Rice', price: 2000, quantity: 2 }],
        total: 4000,
        currency: 'NGN'
      };

      const verification = priceLock.verifyOrderWithExactDiff(order, catalog);

      expect(verification.discrepancies[0].published).toBe('₦2,500');
      expect(verification.discrepancies[0].order).toBe('2x Jollof Rice @ ₦2,000');
    });

    it('should detect missing item', () => {
      const order = usdOrder([
        { name: 'Item 3', price: 30, quantity: 1 } // Not in catalog
      ]);

      const verification = priceLock.verifyOrderWithExactDiff(order, usdCatalog);
      
      expect(verification.valid).toBe(false);
      expect(verification.discrepancies.length).toBe(1);
      expect(verification.discrepancies[0].published).toBe('Not in catalog');
    });

    it('should reject an invalid quantity', () => {
      const order = usdOrder([
        { name: 'Item 1', price: 10, quantity: 0 } // Not a real order
      ]);

      const verification = priceLock.verifyOrderWithExactDiff(order, usdCatalog);

      expect(verification.valid).toBe(false);
      expect(verification.discrepancies[0].order).toContain('invalid quantity');
    });

    it('should accept a larger quantity at the published price', () => {
      const order = usdOrder([
        { name: 'Item 1', price: 10, quantity: 3 }
      ]);

      const verification = priceLock.verifyOrderWithExactDiff(order, usdCatalog);

      // A price list constrains the price, not how many units someone buys
      expect(verification.valid).toBe(true);
      expect(verification.discrepancies.length).toBe(0);
    });
  });

  describe('simulatePriceTamper', () => {
    it('should tamper price correctly', () => {
      const order = usdOrder([
        { name: 'Item 1', price: 10, quantity: 2 },
        { name: 'Item 2', price: 20, quantity: 1 }
      ]);

      const tampered = priceLock.simulatePriceTamper(order, 0, 5);
      
      expect(tampered.items[0].price).toBe(5);
      expect(tampered.total).toBe(30); // 5*2 + 20*1
      // The original order is untouched
      expect(order.items[0].price).toBe(10);
    });
  });

  describe('price-lock tag', () => {
    it('should be 16 lowercase hex characters', async () => {
      const tag = await priceLock.generatePriceLockTag(usdOrder([{ name: 'Item 1', price: 10, quantity: 2 }]), KEY);
      expect(tag).toMatch(/^[0-9a-f]{16}$/);
    });

    it('should verify the order it was issued for', async () => {
      const order = usdOrder([{ name: 'Item 1', price: 10, quantity: 2 }]);
      const tag = await priceLock.generatePriceLockTag(order, KEY);

      expect(await priceLock.verifyPriceLockTag(order, tag, KEY)).toBe(true);
    });

    it('should reject the tag once the total is tampered', async () => {
      const order = usdOrder([{ name: 'Item 1', price: 10, quantity: 2 }]);
      const tag = await priceLock.generatePriceLockTag(order, KEY);
      const tampered = priceLock.simulatePriceTamper(order, 0, 8);

      expect(await priceLock.verifyPriceLockTag(tampered, tag, KEY)).toBe(false);
    });

    it('should reject the tag under a different key', async () => {
      const order = usdOrder([{ name: 'Item 1', price: 10, quantity: 2 }]);
      const tag = await priceLock.generatePriceLockTag(order, KEY);

      expect(await priceLock.verifyPriceLockTag(order, tag, 'f'.repeat(32))).toBe(false);
    });
  });
});
