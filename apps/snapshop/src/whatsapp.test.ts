/**
 * SnapShop WhatsApp & SMS Tests
 */

import { describe, it, expect } from 'vitest';
import * as whatsapp from './utils/whatsapp.js';
import type { Order } from './types.js';

describe('WhatsApp Integration', () => {
  describe('generateWhatsAppLink', () => {
    it('should generate wa.me link with E.164 number', () => {
      const order: Order = {
        id: 'test-order',
        timestamp: Date.now(),
        items: [
          { name: 'Item 1', price: 1000, quantity: 2 }
        ],
        total: 2000,
        currency: 'NGN'
      };

      const link = whatsapp.generateWhatsAppLink('2348012345678', order);
      
      expect(link).toContain('https://wa.me/2348012345678');
      
      // The cart is URL-encoded, so assert on the decoded message
      const message = decodeURIComponent(link.split('?text=')[1]);
      expect(message).toContain('New Order');
      expect(message).toContain('2x Item 1 (₦1,000)');
      expect(message).toContain('Total: ₦2,000');
    });
  });

  describe('parseWhatsAppMessage', () => {
    it('should parse WhatsApp order message', () => {
      const message = `*New Order*

1. 2x Item One (₦2,500)
2. 1x Item Two (₦3,500)

*Total: ₦8,500*`;

      const order = whatsapp.parseWhatsAppMessage(message, 'NGN');
      
      expect(order).not.toBeNull();
      expect(order?.items.length).toBe(2);
      expect(order?.items[0].name).toBe('Item One');
      expect(order?.items[0].price).toBe(2500);
      expect(order?.items[0].quantity).toBe(2);
    });

    it('should return null for invalid message', () => {
      expect(whatsapp.parseWhatsAppMessage('invalid message', 'NGN')).toBeNull();
    });
  });
});

describe('SMS Integration', () => {
  describe('generateSMSLink', () => {
    it('should generate platform-safe sms: link', () => {
      const order: Order = {
        id: 'test-order',
        timestamp: Date.now(),
        items: [
          { name: 'Item 1', price: 1000, quantity: 2 }
        ],
        total: 2000,
        currency: 'NGN'
      };

      const link = whatsapp.generateSMSLink('2348012345678', order);
      
      expect(link).toContain('sms:2348012345678');
      
      // The body is URL-encoded for platform safety, so decode before asserting
      const body = decodeURIComponent(link.split('body=')[1]);
      expect(body).toBe('2xItem+1|2000|NGN');
    });
  });

  describe('parseSMSBody', () => {
    it('should parse SMS body', () => {
      const body = '2xItem+1,1xItem+2|4500|NGN';
      
      const order = whatsapp.parseSMSBody(body, 'NGN');
      
      expect(order).not.toBeNull();
      expect(order?.items.length).toBe(2);
    });
  });
});

describe('E.164 Validation', () => {
  describe('isValidPhoneNumber', () => {
    it('should validate E.164 format', () => {
      expect(whatsapp.isValidPhoneNumber('+1234567890')).toBe(true);
      expect(whatsapp.isValidPhoneNumber('1234567890')).toBe(false);
      expect(whatsapp.isValidPhoneNumber('+1')).toBe(false);
    });
  });

  describe('formatToE164', () => {
    it('should format to E.164', () => {
      expect(whatsapp.formatToE164('08012345678', '234')).toBe('+2348012345678');
      expect(whatsapp.formatToE164('+1234567890', '234')).toBe('+1234567890');
    });
  });
});
