/**
 * SnapShop WhatsApp & SMS Tests
 */

import { describe, it, expect } from 'vitest';
import * as whatsapp from './utils/whatsapp.js';
import type { Order } from './types.js';

const TAG = '0123456789abcdef';

const usdOrder: Order = {
  id: 'test-order',
  timestamp: 1_800_000_000_000,
  items: [
    { name: 'Item 1', price: 10, quantity: 2 }
  ],
  total: 20,
  currency: 'USD'
};

/** The text inside a wa.me link. */
function waMessage(link: string): string {
  return decodeURIComponent(link.split('?text=')[1]);
}

/** The body inside an sms: link, on either platform's separator. */
function smsBody(link: string): string {
  return decodeURIComponent(link.split('body=')[1]);
}

describe('WhatsApp Integration', () => {
  describe('generateWhatsAppLink', () => {
    it('should generate wa.me link with E.164 number', () => {
      const link = whatsapp.generateWhatsAppLink('12025550123', usdOrder);
      
      expect(link).toContain('https://wa.me/12025550123');
      
      const message = waMessage(link);
      expect(message).toContain('New Order');
      expect(message).toContain('2x Item 1 ($10)');
      expect(message).toContain('Total: $20');
    });

    it('should show cents and naira correctly', () => {
      const cents = waMessage(whatsapp.generateWhatsAppLink('12025550123', {
        items: [{ name: 'Jollof Rice', price: 12.5, quantity: 2 }],
        total: 25,
        currency: 'USD'
      }));
      expect(cents).toContain('2x Jollof Rice ($12.50)');

      const naira = waMessage(whatsapp.generateWhatsAppLink('2348012345678', {
        items: [{ name: 'Jollof Rice', price: 2500, quantity: 2 }],
        total: 5000,
        currency: 'NGN'
      }));
      expect(naira).toContain('2x Jollof Rice (₦2,500)');
      expect(naira).toContain('Total: ₦5,000');
    });

    it('should embed the price-lock tag after the total (FR-1.16)', () => {
      const message = waMessage(whatsapp.generateWhatsAppLink('12025550123', usdOrder, TAG));

      const lines = message.split('\n');
      expect(lines[lines.length - 1]).toBe(`Price-lock: ${TAG}`);
      expect(lines[lines.length - 2]).toBe('*Total: $20*');
    });

    it('should omit the tag line when there is no tag', () => {
      const message = waMessage(whatsapp.generateWhatsAppLink('12025550123', usdOrder));
      expect(message).not.toContain('Price-lock');
    });
  });

  describe('parseWhatsAppMessage', () => {
    it('should parse WhatsApp order message', () => {
      const message = `*New Order*

1. 2x Item One ($12.50)
2. 1x Item Two ($9)

*Total: $34*`;

      const order = whatsapp.parseWhatsAppMessage(message, 'USD');
      
      expect(order).not.toBeNull();
      expect(order?.items.length).toBe(2);
      expect(order?.items[0].name).toBe('Item One');
      expect(order?.items[0].price).toBe(12.5);
      expect(order?.items[0].quantity).toBe(2);
      expect(order?.total).toBe(34);
    });

    it('should read back a message it generated, tag included', () => {
      const message = waMessage(whatsapp.generateWhatsAppLink('12025550123', usdOrder, TAG));
      const order = whatsapp.parseWhatsAppMessage(message, 'USD');

      expect(order?.items).toEqual(usdOrder.items);
      expect(order?.total).toBe(usdOrder.total);
    });

    it('should parse a naira order message', () => {
      const message = `1. 2x Item One (₦2,500)
2. 1x Item Two (₦3,500)`;

      const order = whatsapp.parseWhatsAppMessage(message, 'NGN');

      expect(order?.items[0].price).toBe(2500);
      expect(order?.total).toBe(8500);
    });

    it('should return null for invalid message', () => {
      expect(whatsapp.parseWhatsAppMessage('invalid message', 'USD')).toBeNull();
    });
  });
});

describe('SMS Integration', () => {
  describe('generateSMSLink', () => {
    it('should generate platform-safe sms: link', () => {
      const link = whatsapp.generateSMSLink('+12025550123', usdOrder);
      
      expect(link).toContain('sms:+12025550123');
      expect(link).toMatch(/[?&]body=/);
      expect(smsBody(link)).toBe('2xItem+1|20|USD');
    });

    it('should embed the price-lock tag as the last field (FR-1.16)', () => {
      const body = smsBody(whatsapp.generateSMSLink('+12025550123', usdOrder, TAG));

      expect(body).toBe(`2xItem+1|20|USD|${TAG}`);
      // Plain ASCII keeps the message in the GSM-7 alphabet
      expect(body).toMatch(/^[\x20-\x7E]*$/);
    });
  });

  describe('parseSMSBody', () => {
    it('should parse SMS body', () => {
      const order = whatsapp.parseSMSBody('2xItem+1,1xItem+2|45|USD', 'USD');
      
      expect(order).not.toBeNull();
      expect(order?.items.length).toBe(2);
      expect(order?.total).toBe(45);
    });

    it('should ignore an embedded tag', () => {
      const order = whatsapp.parseSMSBody(`2xItem+1|20|USD|${TAG}`, 'USD');

      expect(order?.items).toEqual([{ name: 'Item 1', price: 0, quantity: 2 }]);
      expect(order?.total).toBe(20);
    });
  });
});

describe('E.164 Validation', () => {
  describe('isValidPhoneNumber', () => {
    it('should validate E.164 format', () => {
      expect(whatsapp.isValidPhoneNumber('+12025550123')).toBe(true);
      expect(whatsapp.isValidPhoneNumber('12025550123')).toBe(false);
      expect(whatsapp.isValidPhoneNumber('+1')).toBe(false);
    });
  });

  describe('formatToE164', () => {
    it('should default to US/Canada numbers', () => {
      expect(whatsapp.DEFAULT_COUNTRY_CODE).toBe('1');
      expect(whatsapp.formatToE164('(202) 555-0123')).toBe('+12025550123');
      expect(whatsapp.formatToE164('202.555.0123')).toBe('+12025550123');
    });

    it('should not double a country code that was typed', () => {
      expect(whatsapp.formatToE164('1 202 555 0123')).toBe('+12025550123');
      expect(whatsapp.formatToE164('001 202 555 0123')).toBe('+12025550123');
      expect(whatsapp.formatToE164('+1 (202) 555-0123')).toBe('+12025550123');
    });

    it('should format Nigerian numbers with the 234 country code', () => {
      expect(whatsapp.formatToE164('0801 234 5678', '234')).toBe('+2348012345678');
      expect(whatsapp.formatToE164('2348012345678', '234')).toBe('+2348012345678');
      expect(whatsapp.formatToE164('+234 801 234 5678')).toBe('+2348012345678');
    });
  });
});
