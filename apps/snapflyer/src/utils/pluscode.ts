/**
 * SnapFlyer Plus Codes Utility
 * 
 * Google Plus Code (Open Location Code) parsing and display.
 */

// ============================================================================
// Plus Code Constants
// ============================================================================

const PLUS_CODE_LENGTH = 10;  // 8 characters + 2 separator
const PLUS_CODE_SEPARATOR = '+';

// ============================================================================
// Parse Plus Code
// ============================================================================

/**
 * Parse a Plus Code string to coordinates
 * Plus Code format: 8+ characters, optionally followed by area code
 * Example: 8FVC9G8F+V8 (full code), 9G8F+V8 (short code)
 */
export function parsePlusCode(plusCode: string): { lat: number; lng: number } | null {
  try {
    // Remove separator if present
    const code = plusCode.replace(PLUS_CODE_SEPARATOR, '');
    
    if (code.length < 8) return null;
    
    // Convert to coordinates
    // First 4 chars = latitude, next 4 = longitude
    const latChars = code.substring(0, 4);
    const lngChars = code.substring(4, 8);
    
    const lat = charsToLat(latChars);
    const lng = charsToLng(lngChars);
    
    return { lat, lng };
  } catch {
    return null;
  }
}

/**
 * Convert Plus Code characters to latitude
 */
function charsToLat(chars: string): number {
  const baseLat = -90;
  const precision = 180 / Math.pow(20, chars.length);
  
  let value = 0;
  for (let i = 0; i < chars.length; i++) {
    const charValue = getCharValue(chars[i]);
    value = value * 20 + charValue;
  }
  
  return baseLat + (value + 0.5) * precision;
}

/**
 * Convert Plus Code characters to longitude
 */
function charsToLng(chars: string): number {
  const baseLng = -180;
  const precision = 360 / Math.pow(20, chars.length);
  
  let value = 0;
  for (let i = 0; i < chars.length; i++) {
    const charValue = getCharValue(chars[i]);
    value = value * 20 + charValue;
  }
  
  return baseLng + (value + 0.5) * precision;
}

/**
 * Get numeric value from Plus Code character
 */
function getCharValue(char: string): number {
  const characters = '23456789CFGHJMPQRVWX';
  return characters.indexOf(char.toUpperCase());
}

// ============================================================================
// Generate Plus Code from Coordinates
// ============================================================================

/**
 * Generate Plus Code from latitude/longitude
 */
export function generatePlusCode(lat: number, lng: number, length: number = 10): string {
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return '';
  
  const latChars = latToChars(lat, Math.floor(length / 2));
  const lngChars = lngToChars(lng, Math.floor(length / 2));
  
  return `${latChars}${lngChars}${PLUS_CODE_SEPARATOR}+`;
}

/**
 * Convert latitude to Plus Code characters
 */
function latToChars(lat: number, length: number): string {
  const baseLat = -90;
  const precision = 180 / Math.pow(20, length);
  const characters = '23456789CFGHJMPQRVWX';
  
  let value = Math.floor((lat - baseLat) / precision);
  let result = '';
  
  for (let i = 0; i < length; i++) {
    result = characters[value % 20] + result;
    value = Math.floor(value / 20);
  }
  
  return result;
}

/**
 * Convert longitude to Plus Code characters
 */
function lngToChars(lng: number, length: number): string {
  const baseLng = -180;
  const precision = 360 / Math.pow(20, length);
  const characters = '23456789CFGHJMPQRVWX';
  
  let value = Math.floor((lng - baseLng) / precision);
  let result = '';
  
  for (let i = 0; i < length; i++) {
    result = characters[value % 20] + result;
    value = Math.floor(value / 20);
  }
  
  return result;
}

// ============================================================================
// Format for Maps
// ============================================================================

/**
 * Generate Google Maps URL from Plus Code
 */
export function getGoogleMapsUrl(plusCode: string): string {
  return `https://maps.google.com/?pluscode=${encodeURIComponent(plusCode)}`;
}

/**
 * Generate Apple Maps URL from Plus Code
 */
export function getAppleMapsUrl(plusCode: string): string {
  const coords = parsePlusCode(plusCode);
  if (!coords) return '';
  return `https://maps.apple.com/?ll=${coords.lat},${coords.lng}`;
}

/**
 * Generate OpenStreetMap URL from Plus Code
 */
export function getOSMUrl(plusCode: string): string {
  const coords = parsePlusCode(plusCode);
  if (!coords) return '';
  return `https://www.openstreetmap.org/?mlat=${coords.lat}&mlon=${coords.lng}`;
}

// ============================================================================
// Validate Plus Code
// ============================================================================

/**
 * Validate Plus Code format
 */
export function isValidPlusCode(plusCode: string): boolean {
  const code = plusCode.replace(PLUS_CODE_SEPARATOR, '');
  const pattern = /^[23456789CFGHJMPQRVWX]+$/;
  return pattern.test(code) && code.length >= 8;
}

/**
 * Format Plus Code with separator
 */
export function formatPlusCode(plusCode: string): string {
  const code = plusCode.replace(PLUS_CODE_SEPARATOR, '');
  if (code.length < 8) return plusCode;
  return `${code.substring(0, 6)}${PLUS_CODE_SEPARATOR}${code.substring(6)}`;
}

// ============================================================================
// Demo Plus Codes
// ============================================================================

export const DEMO_PLUS_CODES = [
  { name: 'Lagos Mainland', code: '8FVC9G8F+V8', lat: 6.4492, lng: 3.5875 },
  { name: 'New York City', code: '87G8F44G+J6', lat: 40.7128, lng: -74.0060 },
  { name: 'London', code: '9CQC8G2F+P6', lat: 51.5074, lng: -0.1278 },
  { name: 'Paris', code: '9F4G9F2C+V4', lat: 48.8566, lng: 2.3522 },
] as const;
