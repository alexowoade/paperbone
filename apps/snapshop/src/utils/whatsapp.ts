/**
 * SnapShop WhatsApp & SMS Integration
 * 
 * E.164 wa.me multi-item cart and zero-data SMS checkout.
 */

import { formatPrice, parsePrice } from './currency.js';
import type { Order, OrderItem, CheckoutState } from '../types.js';

/**
 * The link builders only need the cart, not a full persisted order, so they
 * accept this narrower shape. That lets CheckoutState be passed directly.
 */
type Cart = Pick<Order, 'items' | 'total' | 'currency'>;

// ============================================================================
// WhatsApp Integration
// ============================================================================

/**
 * Generate WhatsApp wa.me multi-item cart link
 */
export function generateWhatsAppLink(
  phoneNumber: string,
  order: Cart
): string {
  // Format items for WhatsApp
  const itemsText = order.items.map((item, i) => 
    `${i + 1}. ${item.quantity}x ${item.name} (${formatPrice(item.price, order.currency)})`
  ).join('\n');
  
  const message = `*New Order*\n\n${itemsText}\n\n*Total: ${formatPrice(order.total, order.currency)}*`;
  
  // Encode for URL
  const encoded = encodeURIComponent(message);
  
  // E.164 format for wa.me
  return `https://wa.me/${phoneNumber}?text=${encoded}`;
}

/**
 * Parse WhatsApp message to extract order
 */
export function parseWhatsAppMessage(message: string, currency: string = 'NGN'): Order | null {
  try {
    const items: OrderItem[] = [];
    const lines = message.split('\n').filter(l => l.trim());
    
    for (const line of lines) {
      // Match pattern: "1. 2x Item One (₦2,500)"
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
 */
export function generateSMSLink(phoneNumber: string, order: Cart): string {
  // Format items for SMS (compact)
  const itemsText = order.items.map(item => 
    `${item.quantity}x${item.name.replace(/\s/g, '+')}`
  ).join(',');
  
  const message = `${itemsText}|${order.total}|${order.currency}`;
  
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
export function parseSMSBody(body: string, currency: string = 'NGN'): Order | null {
  try {
    // Format: "1xItem1,2xItem2|total|currency"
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
  phoneNumber: string
): CheckoutState {
  return {
    ...state,
    waLink: generateWhatsAppLink(phoneNumber, state),
    smsLink: generateSMSLink(phoneNumber, state)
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
 * Format phone number to E.164
 */
export function formatToE164(phone: string, defaultCountry: string = '234'): string {
  // Already in E.164 form, keep the caller's country code
  if (phone.trim().startsWith('+')) {
    return `+${phone.replace(/\D/g, '')}`;
  }
  
  let digits = phone.replace(/\D/g, '');
  
  // National trunk prefix: 08012345678 -> 8012345678 before prefixing +234
  if (digits.startsWith('0')) {
    digits = digits.replace(/^0+/, '');
  }
  
  return `+${defaultCountry}${digits}`;
}

// ============================================================================
// Demo Data
// ============================================================================

/**
 * Demo orders for testing
 */
export const DEMO_ORDERS = [
  {
    id: 'demo-1',
    timestamp: Date.now() - 3600000,
    items: [
      { name: 'Jollof Rice', price: 2500, quantity: 2 },
      { name: 'Plantain', price: 1500, quantity: 1 },
      { name: 'Chicken', price: 3500, quantity: 1 }
    ],
    total: 10000,
    currency: 'NGN'
  },
  {
    id: 'demo-2',
    timestamp: Date.now() - 7200000,
    items: [
      { name: 'T-Shirt', price: 5000, quantity: 3 },
      { name: 'Jeans', price: 12000, quantity: 2 }
    ],
    total: 39000,
    currency: 'NGN'
  }
] as const;
