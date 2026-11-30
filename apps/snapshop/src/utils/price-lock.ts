/**
 * SnapShop Price Lock Module
 * 
 * Implements price-lock tags using HMAC-SHA-256 for tamper detection.
 */

import * as hmac from '@core/crypto/hmac.js';
import * as keycard from '@core/crypto/keycard.js';
import { formatPrice } from './currency.js';
import type {
  Order,
  OrderVerification,
  OrderDiscrepancy,
  PriceListItem,
  KeyCardState
} from '../types.js';

// ============================================================================
// Price Lock Tag Generation
// ============================================================================

/**
 * Generate price-lock tag for order
 */
export async function generatePriceLockTag(order: Order, key: string): Promise<string> {
  const payload = JSON.stringify({
    orderId: order.id,
    total: order.total,
    currency: order.currency,
    timestamp: order.timestamp
  });
  
  return await hmac.generateHmacTag(payload, key);
}

/**
 * Verify price-lock tag
 */
export async function verifyPriceLockTag(
  order: Order,
  tag: string,
  key: string
): Promise<boolean> {
  const payload = JSON.stringify({
    orderId: order.id,
    total: order.total,
    currency: order.currency,
    timestamp: order.timestamp
  });
  
  return await hmac.verifyHmacTag(payload, tag, key);
}

// ============================================================================
// Order Verification with Exact-Diff
// ============================================================================

/**
 * Verify order against catalog with exact line-level discrepancy detection
 */
export function verifyOrderWithExactDiff(
  order: Order,
  catalog: PriceListItem[]
): OrderVerification {
  const discrepancies: OrderDiscrepancy[] = [];
  let valid = true;
  
  // Check each order item against catalog
  for (let i = 0; i < order.items.length; i++) {
    const orderItem = order.items[i];
    const catalogItem = catalog.find(item => item.name === orderItem.name);
    
    if (!catalogItem) {
      valid = false;
      discrepancies.push({
        line: i + 1,
        published: 'Not in catalog',
        order: `${orderItem.quantity}x ${orderItem.name} @ ${orderItem.price}`
      });
    } else if (catalogItem.price !== orderItem.price) {
      valid = false;
      discrepancies.push({
        line: i + 1,
        published: formatPrice(catalogItem.price, order.currency),
        order: `${orderItem.quantity}x ${orderItem.name} @ ${formatPrice(orderItem.price, order.currency)}`
      });
    } else if (!Number.isInteger(orderItem.quantity) || orderItem.quantity < 1) {
      // A price list cannot constrain how many units someone buys, but a
      // quantity that is zero, negative or fractional is never a real order.
      valid = false;
      discrepancies.push({
        line: i + 1,
        published: `${formatPrice(catalogItem.price, order.currency)} each`,
        order: `invalid quantity ${orderItem.quantity} for ${orderItem.name}`
      });
    }
  }
  
  return {
    valid,
    discrepancies,
    priceLockTag: '' // Will be set by generatePriceLockTag
  };
}

/**
 * Simulate buyer price tampering (for demo/testing)
 */
export function simulatePriceTamper(order: Order, itemIndex: number, newPrice: number): Order {
  const tampered = JSON.parse(JSON.stringify(order)) as Order;
  if (tampered.items[itemIndex]) {
    tampered.items[itemIndex].price = newPrice;
    tampered.total = tampered.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  }
  return tampered;
}

// ============================================================================
// Key Card Integration
// ============================================================================

/**
 * Generate key card from existing key or create new one
 */
export async function generateKeyCardFromState(keyCardState: KeyCardState): Promise<string> {
  if (keyCardState.keyHex) {
    return keycard.generateKeyCard(keyCardState.keyHex);
  }
  
  // Generate new key
  const keyHex = await generateRandomKey();
  return keycard.generateKeyCard(keyHex);
}

/**
 * Extract key from key card data
 */
export function extractKeyFromKeyCard(cardData: string): string | null {
  return keycard.extractKey(cardData);
}

/**
 * Validate key card data
 */
export function validateKeyCardData(cardData: string): boolean {
  return keycard.validateKeyCard(cardData);
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Generate random 16-byte key in hex format
 */
export async function generateRandomKey(): Promise<string> {
  return hmac.generateRandomKey(16);
}

// ============================================================================
// Price Lock Header
// ============================================================================

/**
 * Create price-lock header for order
 */
export function createPriceLockHeader(order: Order, tag: string): string {
  return `#PriceLock\nOrder: ${order.id}\nTotal: ${order.total}\nTag: ${tag}`;
}

/**
 * Parse price-lock header
 */
export function parsePriceLockHeader(header: string): { orderId: string; total: number; tag: string } | null {
  const lines = header.split('\n');
  if (lines.length < 3) return null;
  
  const orderIdLine = lines.find(l => l.startsWith('Order:'));
  const totalLine = lines.find(l => l.startsWith('Total:'));
  const tagLine = lines.find(l => l.startsWith('Tag:'));
  
  if (!orderIdLine || !totalLine || !tagLine) return null;
  
  return {
    orderId: orderIdLine.substring(7).trim(),
    total: parseFloat(totalLine.substring(7).trim()),
    tag: tagLine.substring(5).trim()
  };
}
