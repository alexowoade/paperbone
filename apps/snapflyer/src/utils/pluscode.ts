/**
 * SnapFlyer Plus Codes Utility
 *
 * Google Plus Code (Open Location Code) parsing and display, decoded offline
 * so a venue pin works without network access (FR-1.2).
 *
 * Open Location Code interleaves the coordinate digits: a code is a sequence
 * of (latitude, longitude) pairs, each pair narrowing the cell by a factor of
 * 20. Digit pair i has resolution PAIR_RESOLUTIONS[i] degrees in both axes,
 * with latitude measured from -90 and longitude from -180.
 */

// ============================================================================
// Plus Code Constants
// ============================================================================

const PLUS_CODE_SEPARATOR = '+';

/** Digits before the separator in a full code. */
const SEPARATOR_POSITION = 8;

/** Open Location Code digit alphabet (20 symbols). */
const ALPHABET = '23456789CFGHJMPQRVWX';

/** Degrees covered by each digit pair, for both latitude and longitude. */
const PAIR_RESOLUTIONS = [20.0, 1.0, 0.05, 0.0025, 0.000125];

/** Longest code this module encodes or decodes (5 pairs = ~14 m). */
const MAX_PAIRS = PAIR_RESOLUTIONS.length;

// ============================================================================
// Parse Plus Code
// ============================================================================

/**
 * Parse a Plus Code string to the centre of the cell it names.
 *
 * Accepts codes with or without the separator, of any even length from 8 to
 * 10 digits. Example: 6FR5CHXQ+M2
 */
export function parsePlusCode(plusCode: string): { lat: number; lng: number } | null {
  const digits = stripCode(plusCode);
  
  if (digits.length < SEPARATOR_POSITION) return null;
  
  // Only whole digit pairs carry position
  const pairs = Math.min(Math.floor(digits.length / 2), MAX_PAIRS);
  
  let lat = -90;
  let lng = -180;
  
  for (let i = 0; i < pairs; i++) {
    const latValue = ALPHABET.indexOf(digits[i * 2]);
    const lngValue = ALPHABET.indexOf(digits[i * 2 + 1]);
    
    if (latValue < 0 || lngValue < 0) return null;
    
    lat += latValue * PAIR_RESOLUTIONS[i];
    lng += lngValue * PAIR_RESOLUTIONS[i];
  }
  
  // Report the centre of the final cell rather than its corner
  const half = PAIR_RESOLUTIONS[pairs - 1] / 2;
  
  return { lat: lat + half, lng: lng + half };
}

/** Size in degrees of the cell a code of this length describes. */
export function getPlusCodeResolution(plusCode: string): number {
  const digits = stripCode(plusCode);
  const pairs = Math.min(Math.floor(digits.length / 2), MAX_PAIRS);
  return PAIR_RESOLUTIONS[Math.max(0, pairs - 1)];
}

/** Remove the separator and any padding, and normalise case. */
function stripCode(plusCode: string): string {
  return plusCode.replace(/\+/g, '').replace(/0+/g, '').toUpperCase();
}

// ============================================================================
// Generate Plus Code from Coordinates
// ============================================================================

/**
 * Generate Plus Code from latitude/longitude
 */
export function generatePlusCode(lat: number, lng: number, length: number = 10): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return '';
  
  const pairs = Math.min(Math.max(Math.floor(length / 2), 4), MAX_PAIRS);
  
  // Latitude 90 lands exactly on the upper bound; pull it into the last cell
  let latRemainder = lat === 90 ? 180 - PAIR_RESOLUTIONS[pairs - 1] : lat + 90;
  let lngRemainder = normalizeLongitude(lng) + 180;
  
  let code = '';
  
  for (let i = 0; i < pairs; i++) {
    const resolution = PAIR_RESOLUTIONS[i];
    
    const latDigit = Math.min(Math.floor(latRemainder / resolution), ALPHABET.length - 1);
    const lngDigit = Math.min(Math.floor(lngRemainder / resolution), ALPHABET.length - 1);
    
    latRemainder -= latDigit * resolution;
    lngRemainder -= lngDigit * resolution;
    
    code += ALPHABET[latDigit] + ALPHABET[lngDigit];
  }
  
  return formatPlusCode(code);
}

/** Wrap longitude into [-180, 180). */
function normalizeLongitude(lng: number): number {
  let value = lng;
  while (value < -180) value += 360;
  while (value >= 180) value -= 360;
  return value;
}

// ============================================================================
// Format for Maps (FR-1.3)
// ============================================================================

/**
 * Coordinates rounded for a URL. Six decimal places is about 0.1 m, finer
 * than the ~14 m cell a 10-digit code names, so nothing is lost.
 */
function coordsForUrl(plusCode: string): { lat: string; lng: string } | null {
  const coords = parsePlusCode(plusCode);
  if (!coords) return null;
  return { lat: coords.lat.toFixed(6), lng: coords.lng.toFixed(6) };
}

/**
 * Generate Google Maps URL from Plus Code.
 *
 * Uses the documented Maps URLs search action. Google resolves a full Plus
 * Code query to its cell and drops a pin there. The undocumented ?pluscode=
 * parameter is not honoured.
 */
export function getGoogleMapsUrl(plusCode: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(plusCode)}`;
}

/**
 * Generate Apple Maps URL from Plus Code.
 *
 * Apple Maps centres on `ll` but only places a pin when `q` is also given;
 * with an explicit `ll`, `q` labels that pin instead of starting a search.
 * The label defaults to the code itself.
 */
export function getAppleMapsUrl(plusCode: string, label: string = plusCode): string {
  const coords = coordsForUrl(plusCode);
  if (!coords) return '';
  return `https://maps.apple.com/?ll=${coords.lat},${coords.lng}&q=${encodeURIComponent(label)}`;
}

/**
 * Generate OpenStreetMap URL from Plus Code.
 *
 * `mlat`/`mlon` place the marker; the `#map` fragment centres and zooms on
 * it, which the marker parameters alone do not guarantee.
 */
export function getOSMUrl(plusCode: string): string {
  const coords = coordsForUrl(plusCode);
  if (!coords) return '';
  return `https://www.openstreetmap.org/?mlat=${coords.lat}&mlon=${coords.lng}#map=18/${coords.lat}/${coords.lng}`;
}

// ============================================================================
// Validate Plus Code
// ============================================================================

/**
 * Validate Plus Code format
 */
export function isValidPlusCode(plusCode: string): boolean {
  const digits = stripCode(plusCode);
  
  if (digits.length < SEPARATOR_POSITION) return false;
  if (digits.length % 2 !== 0) return false;
  if (!new RegExp(`^[${ALPHABET}]+$`).test(digits)) return false;
  
  // Latitude spans 180 degrees, so the first latitude digit cannot exceed 8
  return ALPHABET.indexOf(digits[0]) < 9;
}

/**
 * Format Plus Code with separator after the eighth digit
 */
export function formatPlusCode(plusCode: string): string {
  const digits = stripCode(plusCode);
  if (digits.length <= SEPARATOR_POSITION) return digits;
  
  return `${digits.substring(0, SEPARATOR_POSITION)}${PLUS_CODE_SEPARATOR}${digits.substring(SEPARATOR_POSITION)}`;
}

// ============================================================================
// Demo Plus Codes
// ============================================================================

/** Codes generated from the stated coordinates, so they round-trip. */
export const DEMO_PLUS_CODES = [
  { name: 'Lagos Mainland', code: '6FR5CHXQ+M2', lat: 6.4492, lng: 3.5875 },
  { name: 'New York City', code: '87G7PX7V+4H', lat: 40.7128, lng: -74.006 },
  { name: 'London', code: '9C3XGV4C+XV', lat: 51.5074, lng: -0.1278 },
  { name: 'Paris', code: '8FW4V942+JV', lat: 48.8566, lng: 2.3522 },
] as const;
