/**
 * SnapFlyer Types
 */

// ============================================================================
// Event Data
// ============================================================================

/** When an event is, as printed on the flyer (or typed in Tap-to-Fix). */
export interface WhenFields {
  /** Date or date range as printed, e.g. "15 Oct - 14 Dec 2026". */
  date: string;
  /** Start and end time as printed, e.g. "14H", "2pm"; empty when not printed. */
  startTime: string;
  endTime: string;
  /** IANA time zone, e.g. "Europe/Brussels"; empty to use this device's zone. */
  timezone: string;
}

export interface EventData {
  id: string;
  title: string;
  date: string;  // ISO timestamp, or the printed text when it is not a calendar date
  endDate?: string;  // ISO timestamp; when absent, calendars get a 2-hour default
  timezone: string;  // IANA zone (e.g., Africa/Lagos)
  /** Date, times and zone as printed or typed in Tap-to-Fix; date, endDate and timezone come from these. */
  when?: WhenFields;
  location: string;
  venueCoords?: { lat: number; lng: number };
  venuePlusCode?: string;
  landmark: string;
  description: string;
  colors: string[];  // Extracted from flyer
  price?: number;
  currency?: string;
}

// ============================================================================
// RSVP Data
// ============================================================================

export interface RSVP {
  guestName: string;
  guestCount: number;
  dietaryRestrictions?: string;
  timestamp: number;
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface RSVPVerification {
  valid: boolean;
  duplicate: boolean;
  guestName: string;
  guestCount: number;
  timestamp: number;
  checkInTag: string;
}

// ============================================================================
// Gate Pass
// ============================================================================

export interface GatePass {
  eventId: string;
  guestId: string;
  guestName: string;
  timestamp: number;
  status: 'pending' | 'passed' | 'denied';
  checkInTag: string;
}

// ============================================================================
// Theme Data
// ============================================================================

export interface ThemeData {
  colors: string[];
  background: string;
  foreground: string;
}

// ============================================================================
// Camera States
// ============================================================================

export interface CameraState {
  status: 'idle' | 'scanning' | 'analyzing' | 'complete';
  image: string | null;
  crops: string[];
  event: EventData | null;
}

// ============================================================================
// Gate Mode States
// ============================================================================

export interface GateState {
  active: boolean;
  muted: boolean;
  validPass: boolean | null;
  lastScan: number;
}

// ============================================================================
// Timezone Data
// ============================================================================

export interface TimezoneBannerData {
  localZone: string;
  eventZone: string;
  eventDate: Date;
  localDate: Date;
  conversion: string;
  needsConversion: boolean;
}
