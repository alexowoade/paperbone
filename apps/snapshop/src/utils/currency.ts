/**
 * SnapShop Currency Parser
 * 
 * Global currency support with ISO 4217 minor-unit rules and shorthand parsing.
 */

import type { PriceListItem } from '../types.js';

// Currency minor units (number of decimal places)
const CURRENCY_MINOR_UNITS: Record<string, number> = {
  // 0 decimals
  JPY: 0, KRW: 0, XOF: 0, XAF: 0, XPF: 0, KRW: 0,
  CLP: 0,ISK: 0,BOB: 0, COP: 0, PYG: 0, VND: 0,
  
  // 2 decimals (default)
  NGN: 2, USD: 2, EUR: 2, GBP: 2, INR: 2, KES: 2, GHS: 2, BRL: 2,
  CAD: 2, AUD: 2, CHF: 2, CNY: 2, JPY: 0
};

/**
 * Get minor units for a currency
 */
export function getMinorUnits(currency: string): number {
  return CURRENCY_MINOR_UNITS[currency.toUpperCase()] ?? 2;
}

/**
 * Parse price string to number
 * Supports: 2.5k, 1.2m, /-, European 2.500,00, #2.5k, NGN2500
 */
export function parsePrice(priceStr: string, currency: string = 'NGN'): number | null {
  const clean = priceStr.trim();
  
  // Empty string
  if (!clean) return null;
  
  // Handle /- (free)
  if (clean === '/-') return 0;
  
  // Handle European format: 2.500,00 -> 2500.00
  let formatted = clean.replace(/\./g, '').replace(',', '.');
  
  // Handle shorthand: 2.5k -> 2500, 1.2m -> 1200000
  const shorthandMatch = formatted.match(/^([\d.,]+)([kKmM])?$/);
  if (shorthandMatch) {
    const [, num, unit] = shorthandMatch;
    let value = parseFloat(num.replace(/,/g, ''));
    
    if (unit) {
      if (unit.toLowerCase() === 'k') value *= 1000;
      if (unit.toLowerCase() === 'm') value *= 1000000;
    }
    
    return value;
  }
  
  // Handle currency symbol prefix (except # which is special)
  const symbolMatch = formatted.match(/^([A-Z]{3})?([\d.,]+)$/);
  if (symbolMatch) {
    const [, symbol, num] = symbolMatch;
    
    // Guard # prefix: only NGN when paired with k multiplier
    if (clean.startsWith('#')) {
      const kMultiplier = clean.toLowerCase().includes('k');
      if (currency.toUpperCase() === 'NGN' || kMultiplier) {
        const numOnly = clean.replace('#', '');
        return parseFloat(numOnly.replace(/[kKmM]/g, match => {
          if (match.toLowerCase() === 'k') return '000';
          if (match.toLowerCase() === 'm') return '000000';
          return match;
        }));
      }
      return null; // Reject # for non-NGN stores
    }
    
    return parseFloat(num.replace(/,/g, ''));
  }
  
  // Direct number
  const direct = parseFloat(clean.replace(/,/g, ''));
  return isNaN(direct) ? null : direct;
}

/**
 * Format number as price string
 */
export function formatPrice(price: number, currency: string = 'NGN'): string {
  const units = getMinorUnits(currency);
  const formatted = price.toLocaleString('en-US', {
    minimumFractionDigits: units,
    maximumFractionDigits: units
  });
  
  // Currency symbols
  const symbols: Record<string, string> = {
    NGN: '₦', USD: '$', EUR: '€', GBP: '£', INR: '₹',
    KES: 'KSh', GHS: '₵', BRL: 'R$', CAD: 'C$', AUD: 'A$'
  };
  
  const symbol = symbols[currency.toUpperCase()] ?? currency + ' ';
  return symbol + formatted;
}

/**
 * Extract currency from string
 */
export function extractCurrency(text: string): string {
  const symbols: Record<string, string> = {
    '₦': 'NGN', '$': 'USD', '€': 'EUR', '£': 'GBP', '₹': 'INR',
    'KSh': 'KES', '₵': 'GHS', 'R': 'BRL', 'C$': 'CAD', 'A$': 'AUD'
  };
  
  for (const [symbol, code] of Object.entries(symbols)) {
    if (text.includes(symbol)) return code;
  }
  
  // Check for ISO codes
  const isoMatch = text.match(/\b([A-Z]{3})\b/);
  if (isoMatch) {
    const code = isoMatch[1].toUpperCase();
    if (Object.keys(CURRENCY_MINOR_UNITS).includes(code)) return code;
  }
  
  return 'NGN'; // Default
}

/**
 * Parse price list items from text
 */
export function parsePriceList(text: string, currency: string = 'NGN'): PriceListItem[] {
  const lines = text.split('\n').filter(line => line.trim());
  const items: PriceListItem[] = [];
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    // Try to extract name and price
    // Pattern: "Item name - ₦2,500" or "Item name: 2.5k" etc.
    const match = line.match(/^(.+?)[\s:-]+(.+)$/);
    
    if (match) {
      const name = match[1].trim();
      const priceStr = match[2].trim();
      const price = parsePrice(priceStr, currency);
      
      if (price !== null) {
        items.push({
          id: `item-${i}`,
          name,
          price,
          currency,
          confidence: 0.9
        });
      }
    }
  }
  
  return items;
}
