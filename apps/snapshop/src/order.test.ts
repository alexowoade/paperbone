/**
 * SnapShop Order Verification Tests
 */

import { describe, it, expect } from 'vitest';
import * as priceLock from './utils/price-lock.js';
import type { Order, PriceListItem } from './types.js';

describe('Order Verification', () => {
  describe('verifyOrderWithExactDiff', () => {
    it('should verify matching order', () => {
      const order: Order = {
        id: 'test-order',
        timestamp: Date.now(),
        items: [
          { name: 'Item 1', price: 1000, quantity: 2 },
          { name: 'Item 2', price: 2000, quantity: 1 }
        ],
        total: 4000,
        currency: 'NGN'
      };

      const catalog: PriceListItem[] = [
        { id: '1', name: 'Item 1', price: 1000, currency: 'NGN', confidence: 0.9 },
        { id: '2', name: 'Item 2', price: 2000, currency: 'NGN', confidence: 0.9 }
      ];

      const verification = priceLock.verifyOrderWithExactDiff(order, catalog);
      
      expect(verification.valid).toBe(true);
      expect(verification.discrepancies.length).toBe(0);
    });

    it('should detect price mismatch', () => {
      const order: Order = {
        id: 'test-order',
        timestamp: Date.now(),
        items: [
          { name: 'Item 1', price: 1500, quantity: 2 } // Tampered!
        ],
        total: 3000,
        currency: 'NGN'
      };

      const catalog: PriceListItem[] = [
        { id: '1', name: 'Item 1', price: 1000, currency: 'NGN', confidence: 0.9 }
      ];

      const verification = priceLock.verifyOrderWithExactDiff(order, catalog);
      
      expect(verification.valid).toBe(false);
      expect(verification.discrepancies.length).toBe(1);
      expect(verification.discrepancies[0].line).toBe(1);
      expect(verification.discrepancies[0].published).toBe('₦1,000');
      expect(verification.discrepancies[0].order).toBe('2x Item 1 @ ₦1,500');
    });

    it('should detect missing item', () => {
      const order: Order = {
        id: 'test-order',
        timestamp: Date.now(),
        items: [
          { name: 'Item 3', price: 3000, quantity: 1 } // Not in catalog
        ],
        total: 3000,
        currency: 'NGN'
      };

      const catalog: PriceListItem[] = [
        { id: '1', name: 'Item 1', price: 1000, currency: 'NGN', confidence: 0.9 }
      ];

      const verification = priceLock.verifyOrderWithExactDiff(order, catalog);
      
      expect(verification.valid).toBe(false);
      expect(verification.discrepancies.length).toBe(1);
      expect(verification.discrepancies[0].published).toBe('Not in catalog');
    });

    it('should reject an invalid quantity', () => {
      const order: Order = {
        id: 'test-order',
        timestamp: Date.now(),
        items: [
          { name: 'Item 1', price: 1000, quantity: 0 } // Not a real order
        ],
        total: 0,
        currency: 'NGN'
      };

      const catalog: PriceListItem[] = [
        { id: '1', name: 'Item 1', price: 1000, currency: 'NGN', confidence: 0.9 }
      ];

      const verification = priceLock.verifyOrderWithExactDiff(order, catalog);

      expect(verification.valid).toBe(false);
      expect(verification.discrepancies[0].order).toContain('invalid quantity');
    });

    it('should accept a larger quantity at the published price', () => {
      const order: Order = {
        id: 'test-order',
        timestamp: Date.now(),
        items: [
          { name: 'Item 1', price: 1000, quantity: 3 }
        ],
        total: 3000,
        currency: 'NGN'
      };

      const catalog: PriceListItem[] = [
        { id: '1', name: 'Item 1', price: 1000, currency: 'NGN', confidence: 0.9 }
      ];

      const verification = priceLock.verifyOrderWithExactDiff(order, catalog);

      // A price list constrains the price, not how many units someone buys
      expect(verification.valid).toBe(true);
      expect(verification.discrepancies.length).toBe(0);
    });
  });

  describe('simulatePriceTamper', () => {
    it('should tamper price correctly', () => {
      const order: Order = {
        id: 'test-order',
        timestamp: Date.now(),
        items: [
          { name: 'Item 1', price: 1000, quantity: 2 },
          { name: 'Item 2', price: 2000, quantity: 1 }
        ],
        total: 4000,
        currency: 'NGN'
      };

      const tampered = priceLock.simulatePriceTamper(order, 0, 500);
      
      expect(tampered.items[0].price).toBe(500);
      expect(tampered.total).toBe(3000); // 500*2 + 2000*1
    });
  });
});
