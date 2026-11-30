/**
 * SnapShop WhatsApp & SMS Integration
 * 
 * E.164 wa.me multi-item cart and zero-data SMS checkout. Both carry the
 * order's price-lock tag (FR-1.16), so a buyer with no mobile data sends the
 * same proof as one on WhatsApp.
 */

import { DEFAULT_CURRENCY, formatPrice, parsePrice } from './currency.js';
import type { Order, OrderItem, CheckoutState } from '../types.js';

/**
 * The link builders only need the cart, not a full persisted order, so they
 * accept this narrower shape. That lets CheckoutState be passed directly.
 */
type Cart = Pick<Order, 'items' | 'total' | 'currency'>;

/** Label that introduces the tag in a WhatsApp message. */
export const PRICE_LOCK_LABEL = 'Price-lock';

/** Default country calling code for numbers typed without one (US/Canada). */
export const DEFAULT_COUNTRY_CODE = '1';

// ============================================================================
// WhatsApp Integration
// ============================================================================

/**
 * Generate WhatsApp wa.me multi-item cart link.
 *
 * When a price-lock tag is given it is appended as its own line, after the
 * total, so the item lines keep the format parseWhatsAppMessage reads.
 */
export function generateWhatsAppLink(
  phoneNumber: string,
  order: Cart,
  priceLockTag?: string
): string {
  // Format items for WhatsApp
  const itemsText = order.items.map((item, i) => 
    `${i + 1}. ${item.quantity}x ${item.name} (${formatPrice(item.price, order.currency)})`
  ).join('\n');
  
  let message = `*New Order*\n\n${itemsText}\n\n*Total: ${formatPrice(order.total, order.currency)}*`;
  
  if (priceLockTag) {
    message += `\n${PRICE_LOCK_LABEL}: ${priceLockTag}`;
  }
  
  // Encode for URL
  const encoded = encodeURIComponent(message);
  
  // E.164 format for wa.me
  return `https://wa.me/${phoneNumber}?text=${encoded}`;
}

/**
 * Parse WhatsApp message to extract order
 */
export function parseWhatsAppMessage(message: string, currency: string = DEFAULT_CURRENCY): Order | null {
  try {
    const items: OrderItem[] = [];
    const lines = message.split('\n').filter(l => l.trim());
    
    for (const line of lines) {
      // Match pattern: "1. 2x Item One ($12.50)"
      // The price group accepts anything but ")" so currency symbols survive
      // to parsePrice, which knows how to strip them.
      const match = line.match(/^\s*\d+\.\s+(\d+)x\s+(.+?)\s*\(([^)]+)\)/);
      
      if (match) {
        const quantity = parseInt(match[1]);
        const name = match[2].trim();
        const price = parsePrice(match[3].trim(), currency);
        
        if (price !== null && Number.isFinite(quantity)) {
          items.push({ name, price, quantity });
        }
      }
    }
    
    if (items.length > 0) {
      return {
        id: `wa-${Date.now()}`,
        timestamp: Date.now(),
        items,
        total: items.reduce((sum, item) => sum + item.price * item.quantity, 0),
        currency
      };
    }
    
    return null;
  } catch {
    return null;
  }
}

// ============================================================================
// Zero-Data SMS Integration
// ============================================================================

/**
 * Generate zero-data SMS link
 * Uses platform-safe ?body= / &body= parameters
 *
 * Body format: "<qty>x<name>,...|<total>|<currency>[|<price-lock tag>]".
 * The tag is lowercase hex, so it stays inside the GSM-7 alphabet and does
 * not push the message into UCS-2.
 */
export function generateSMSLink(phoneNumber: string, order: Cart, priceLockTag?: string): string {
  // Format items for SMS (compact)
  const itemsText = order.items.map(item => 
    `${item.quantity}x${item.name.replace(/\s/g, '+')}`
  ).join(',');
  
  const fields = [itemsText, String(order.total), order.currency];
  if (priceLockTag) fields.push(priceLockTag);
  
  const message = fields.join('|');
  
  // Platform detection
  const isAndroid = /Android/i.test(navigator.userAgent);
  
  if (isAndroid) {
    return `sms:${phoneNumber}?body=${encodeURIComponent(message)}`;
  } else {
    // iOS uses &body=
    return `sms:${phoneNumber}&body=${encodeURIComponent(message)}`;
  }
}

/**
 * Parse SMS body to extract order
 */
export function parseSMSBody(body: string, currency: string = DEFAULT_CURRENCY): Order | null {
  try {
    // Format: "1xItem1,2xItem2|total|currency[|tag]"; the tag is not part of
    // the order itself, so it is ignored here.
    const parts = body.split('|');
    if (parts.length < 2) return null;
    
    const itemsText = parts[0];
    const total = parseFloat(parts[1]);
    
    const items: OrderItem[] = itemsText.split(',').map(itemText => {
      const match = itemText.match(/(\d+)x(.+)/);
      if (match) {
        return {
          name: match[2].replace(/\+/g, ' '),
          price: 0, // Will be looked up from catalog
          quantity: parseInt(match[1])
        };
      }
      return { name: itemText, price: 0, quantity: 1 };
    });
    
    if (items.length > 0) {
      return {
        id: `sms-${Date.now()}`,
        timestamp: Date.now(),
        items,
        total: isNaN(total) ? 0 : total,
        currency
      };
    }
    
    return null;
  } catch {
    return null;
  }
}

// ============================================================================
// Checkout State
// ============================================================================

/**
 * Generate checkout state for order
 */
export function generateCheckoutState(order: Order): CheckoutState {
  return {
    items: order.items,
    total: order.total,
    currency: order.currency,
    waLink: '',
    smsLink: ''
  };
}

/**
 * Generate links for checkout state
 */
export function addLinksToCheckout(
  state: CheckoutState,
  phoneNumber: string,
  priceLockTag?: string
): CheckoutState {
  return {
    ...state,
    waLink: generateWhatsAppLink(phoneNumber, state, priceLockTag),
    smsLink: generateSMSLink(phoneNumber, state, priceLockTag)
  };
}

// ============================================================================
// E.164 Validation
// ============================================================================

/**
 * Validate E.164 phone number format
 */
export function isValidPhoneNumber(phone: string): boolean {
  // E.164: +[country-code][number], max 15 digits
  const e164Regex = /^\+[1-9]\d{1,14}$/;
  return e164Regex.test(phone);
}

/**
 * Format phone number to E.164.
 *
 * Handles the forms people actually type:
 *   (202) 555-0123      -> +12025550123   national number, default country added
 *   1 202 555 0123      -> +12025550123   country code already present
 *   001 202 555 0123    -> +12025550123   international dialling prefix
 *   0801 234 5678, 234  -> +2348012345678 national trunk zero dropped
 */
export function formatToE164(phone: string, defaultCountry: string = DEFAULT_COUNTRY_CODE): string {
  // Already in E.164 form, keep the caller's country code
  if (phone.trim().startsWith('+')) {
    return `+${phone.replace(/\D/g, '')}`;
  }
  
  // Leading zeros are either a national trunk prefix (0801...) or an
  // international dialling prefix (001...); neither belongs in E.164.
  const digits = phone.replace(/\D/g, '').replace(/^0+/, '');
  
  // National significant numbers are at most 10 digits in the default
  // markets (US/Canada and Nigeria), so anything longer that already starts
  // with the country code was typed with it.
  if (digits.startsWith(defaultCountry) && digits.length > 10) {
    return `+${digits}`;
  }
  
  return `+${defaultCountry}${digits}`;
}

// ============================================================================
// Demo Data
// ============================================================================

/**
 * Demo orders for testing. US dollars first; the naira order shows the same
 * flow for a Lagos stall.
 */
export const DEMO_ORDERS = [
  {
    id: 'demo-1',
    timestamp: Date.now() - 3600000,
    items: [
      { name: 'Jollof Rice', price: 12.5, quantity: 2 },
      { name: 'Plantain', price: 4.5, quantity: 1 },
      { name: 'Chicken', price: 9, quantity: 1 }
    ],
    total: 38.5,
    currency: 'USD'
  },
  {
    id: 'demo-2',
    timestamp: Date.now() - 7200000,
    items: [
      { name: 'T-Shirt', price: 18, quantity: 3 },
      { name: 'Jeans', price: 45, quantity: 2 }
    ],
    total: 144,
    currency: 'USD'
  },
  {
    id: 'demo-3',
    timestamp: Date.now() - 10800000,
    items: [
      { name: 'Jollof Rice', price: 2500, quantity: 2 },
      { name: 'Plantain', price: 1500, quantity: 1 },
      { name: 'Chicken', price: 3500, quantity: 1 }
    ],
    total: 10000,
    currency: 'NGN'
  }
] as const;
