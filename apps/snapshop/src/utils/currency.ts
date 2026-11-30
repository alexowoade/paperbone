/**
 * SnapShop Currency Parser
 * 
 * Global currency support with ISO 4217 minor-unit rules and shorthand parsing.
 */

import type { PriceListItem } from '../types.js';

/**
 * Minor units (decimal places) per ISO 4217.
 * Anything not listed falls back to 2, which covers the large majority.
 */
const CURRENCY_MINOR_UNITS: Record<string, number> = {
  // Zero-decimal currencies
  JPY: 0, KRW: 0, XOF: 0, XAF: 0, XPF: 0,
  CLP: 0, ISK: 0, PYG: 0, VND: 0, UGX: 0, RWF: 0, DJF: 0, GNF: 0,

  // Two-decimal currencies
  USD: 2, NGN: 2, EUR: 2, GBP: 2, INR: 2, KES: 2, GHS: 2, BRL: 2,
  CAD: 2, AUD: 2, CHF: 2, CNY: 2, ZAR: 2, EGP: 2, MAD: 2, TZS: 2,
  BOB: 2, COP: 2
};

/**
 * Symbols used when rendering a price. Currencies absent from this map render
 * as "<CODE> 1,000", which is the correct fallback for codes with no widely
 * recognised symbol.
 */
const FORMAT_SYMBOLS: Record<string, string> = {
  USD: '$', NGN: '₦', EUR: '€', GBP: '£', INR: '₹',
  KES: 'KSh', GHS: '₵', BRL: 'R$', CAD: 'C$', AUD: 'A$'
};

/**
 * Symbols stripped before parsing. Broader than FORMAT_SYMBOLS on purpose.
 * Multi-character dollar prefixes come first so "US$" and "R$" are removed
 * whole rather than leaving a stray "US" or "R" behind.
 */
const PARSE_SYMBOLS = /US\$|KSh|R\$|C\$|A\$|[₦$€£₹¥₵]/gi;

/** Default store currency when a caller does not specify one. */
export const DEFAULT_CURRENCY = 'USD';

/**
 * Get minor units for a currency
 */
export function getMinorUnits(currency: string): number {
  return CURRENCY_MINOR_UNITS[currency.toUpperCase()] ?? 2;
}

/**
 * Parse price string to number
 * Supports: $12.50, US$12.50, 2.5k, 1.2m, /-, European 2.500,00, USD12.50,
 * and naira forms such as ₦2,500 and #2.5k
 */
export function parsePrice(priceStr: string, currency: string = DEFAULT_CURRENCY): number | null {
  const clean = priceStr.trim();
  
  if (!clean) return null;
  
  // "/-" is written on Nigerian and East African price lists to mean free
  if (clean === '/-') return 0;
  
  // FR-1.3: "#" is handwriting shorthand for naira. Note it, then strip it, so
  // the guard below can decide whether to honour it.
  const hashPrefixed = clean.startsWith('#');
  let body = hashPrefixed ? clean.substring(1) : clean;
  
  // Remove currency markers wherever they sit
  body = body.replace(PARSE_SYMBOLS, '');
  body = body.replace(/^[A-Za-z]{3}(?=[\d.,])/, '');   // leading ISO code: USD12.50
  body = body.replace(/(?<=[\d.,])[A-Za-z]{3}$/, '');  // trailing ISO code: 12.50USD
  body = body.trim();
  
  if (!body) return null;
  
  // Split off an optional k/m multiplier (FR-1.2)
  const match = body.match(/^([\d.,\s]+?)\s*([kKmM])?$/);
  if (!match) return null;
  
  const value = parseNumeric(match[1].replace(/\s/g, ''));
  if (value === null) return null;
  
  const unit = match[2]?.toLowerCase();
  const multiplier = unit === 'k' ? 1_000 : unit === 'm' ? 1_000_000 : 1;
  
  // FR-1.3: only map "#" to naira when the store already trades in NGN, or
  // when a k/m multiplier makes the intent unambiguous. Otherwise reject, so a
  // dollar store never silently reads "#2500" as a price.
  if (hashPrefixed && currency.toUpperCase() !== 'NGN' && !unit) {
    return null;
  }
  
  return value * multiplier;
}

/**
 * Interpret a bare numeric string, resolving separator ambiguity.
 *
 * "2.500,00" is European and means 2500; "2,500.00" is Anglo and means the
 * same; "2.5" is a decimal. The rule: when both separators appear the
 * right-most is the decimal point, otherwise a separator is thousands grouping
 * only if it repeats or leaves exactly three trailing digits.
 */
function parseNumeric(raw: string): number | null {
  if (!raw || !/\d/.test(raw)) return null;
  
  const lastDot = raw.lastIndexOf('.');
  const lastComma = raw.lastIndexOf(',');
  
  let normalized: string;
  
  if (lastDot >= 0 && lastComma >= 0) {
    normalized = lastComma > lastDot
      ? raw.replace(/\./g, '').replace(',', '.')  // European: 2.500,00
      : raw.replace(/,/g, '');                    // Anglo: 2,500.00
  } else if (lastComma >= 0) {
    normalized = isGrouping(raw, ',') ? raw.replace(/,/g, '') : raw.replace(',', '.');
  } else if (lastDot >= 0) {
    normalized = isGrouping(raw, '.') ? raw.replace(/\./g, '') : raw;
  } else {
    normalized = raw;
  }
  
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/** A single separator is grouping if it repeats or leaves three digits behind. */
function isGrouping(raw: string, separator: string): boolean {
  const parts = raw.split(separator);
  if (parts.length > 2) return true;      // 1.000.000
  return parts[1]?.length === 3;          // 2,500
}

/**
 * Format number as price string.
 *
 * Whole amounts print without decimals, which is how market price lists are
 * written; fractional amounts print the currency's full minor units.
 */
export function formatPrice(price: number, currency: string = DEFAULT_CURRENCY): string {
  const units = getMinorUnits(currency);
  const formatted = price.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(price) ? 0 : units,
    maximumFractionDigits: units
  });
  
  const symbol = FORMAT_SYMBOLS[currency.toUpperCase()] ?? currency + ' ';
  return symbol + formatted;
}

/**
 * Extract currency from string
 *
 * Symbols are checked longest first. Several currencies write a prefixed
 * dollar sign (R$, C$, A$), so a bare "$" check must come after them or
 * "R$10" would read as US dollars.
 */
export function extractCurrency(text: string): string {
  const symbols: Array<[string, string]> = [
    ['US$', 'USD'], ['R$', 'BRL'], ['C$', 'CAD'], ['A$', 'AUD'], ['KSh', 'KES'],
    ['$', 'USD'], ['₦', 'NGN'], ['€', 'EUR'], ['£', 'GBP'], ['₹', 'INR'], ['₵', 'GHS']
  ];
  
  for (const [symbol, code] of symbols) {
    if (text.includes(symbol)) return code;
  }
  
  // Check for ISO codes
  const isoMatch = text.match(/\b([A-Z]{3})\b/);
  if (isoMatch) {
    const code = isoMatch[1].toUpperCase();
    if (Object.keys(CURRENCY_MINOR_UNITS).includes(code)) return code;
  }
  
  return DEFAULT_CURRENCY;
}

/**
 * Parse price list items from text
 */
export function parsePriceList(text: string, currency: string = DEFAULT_CURRENCY): PriceListItem[] {
  const lines = text.split('\n').filter(line => line.trim());
  const items: PriceListItem[] = [];
  
  for (let i = 0; i < lines.length; i++) {
    const split = splitNameAndPrice(lines[i].trim(), currency);
    if (!split) continue;
    
    items.push({
      id: `item-${i}`,
      name: split.name,
      price: split.price,
      currency,
      confidence: 0.9
    });
  }
  
  return items;
}

/**
 * Separate an item name from its price.
 *
 * Scans boundaries right to left and takes the first trailing token that
 * actually parses, so names containing separators survive: "T-Shirt - $18"
 * and "Jollof Rice 12.50" both split correctly.
 *
 * Dots count as boundaries so menu dot leaders work ("Plantain ..... $4.50"),
 * except a dot between two digits, which is a decimal point. Without that
 * exception "$12.50" would split into a name ending "$12" and a price of 50.
 */
function splitNameAndPrice(
  line: string,
  currency: string
): { name: string; price: number } | null {
  const boundary = /[\s:\-–—|.]/;
  const digit = /\d/;
  
  for (let i = line.length - 1; i > 0; i--) {
    if (!boundary.test(line[i])) continue;
    if (line[i] === '.' && digit.test(line[i - 1]) && digit.test(line[i + 1] ?? '')) continue;
    
    const priceStr = line.substring(i + 1).trim();
    if (!priceStr) continue;
    
    const name = line.substring(0, i).replace(/[\s:\-–—|.]+$/, '').trim();
    if (!name) continue;
    
    const price = parsePrice(priceStr, currency);
    if (price !== null) return { name, price };
  }
  
  return null;
}
