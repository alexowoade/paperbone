/**
 * SnapFlyer Types
 */

// ============================================================================
// Event Data
// ============================================================================

export interface EventData {
  id: string;
  title: string;
  date: string;  // ISO timestamp
  endDate?: string;  // ISO timestamp; when absent, calendars get a 2-hour default
  timezone: string;  // IANA zone (e.g., Africa/Lagos)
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
