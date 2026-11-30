/**
 * SnapFlyer Timezone Utility
 * 
 * Diaspora timezone banner with IANA zone support.
 */

import type { TimezoneBannerData } from '../types.js';

// ============================================================================
// Timezone Conversion
// ============================================================================

/**
 * Get timezone banner data
 */
export function getTimezoneBannerData(
  eventDate: string,
  eventZone: string,
  guestZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone
): TimezoneBannerData {
  const eventDateObj = new Date(eventDate);
  
  // Get guest's local date in event time
  const eventInGuestZone = new Date(eventDateObj.toLocaleString('en-US', { timeZone: guestZone }));
  const localInEventZone = new Date(eventDateObj.toLocaleString('en-US', { timeZone: eventZone }));
  
  // Check if zones differ
  const needsConversion = guestZone !== eventZone;
  
  // Format conversion text
  const conversion = formatTimezoneConversion(
    eventDateObj,
    eventZone,
    guestZone
  );
  
  return {
    localZone: guestZone,
    eventZone,
    eventDate: eventDateObj,
    localDate: eventInGuestZone,
    conversion,
    needsConversion
  };
}

/**
 * Format timezone conversion text
 */
function formatTimezoneConversion(
  eventDate: Date,
  eventZone: string,
  guestZone: string
): string {
  const eventFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: eventZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    timeZoneName: 'short'
  });
  
  const guestFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: guestZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    timeZoneName: 'short'
  });
  
  const eventTime = eventFormatter.format(eventDate);
  const guestTime = guestFormatter.format(eventDate);
  
  return `${guestTime} (Local) ↔ ${eventTime} (${eventZone})`;
}

/**
 * Get IANA timezone from user
 */
export function getUserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * Check if guest timezone differs from event timezone
 */
export function needsTimezoneConversion(
  eventZone: string,
  guestZone: string = getUserTimezone()
): boolean {
  return eventZone !== guestZone;
}

// ============================================================================
// Format Date for Display
// ============================================================================

/**
 * Format event date for display in timezone
 */
export function formatEventDate(
  date: string,
  timezone: string,
  format: 'short' | 'long' | 'time' = 'long'
): string {
  const options: Intl.DateTimeFormatOptions = {
    timeZone: timezone,
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  };
  
  if (format === 'long') {
    options.hour = 'numeric';
    options.minute = 'numeric';
    options.timeZoneName = 'short';
  } else if (format === 'time') {
    options.hour = 'numeric';
    options.minute = 'numeric';
    options.timeZoneName = 'short';
    delete options.weekday;
    delete options.month;
    delete options.day;
  }
  
  return new Intl.DateTimeFormat('en-US', options).format(new Date(date));
}

// ============================================================================
// Demo Timezones
// ============================================================================

export const DEMO_TIMEZONES = [
  { name: 'Lagos, Nigeria', zone: 'Africa/Lagos' },
  { name: 'New York, USA', zone: 'America/New_York' },
  { name: 'London, UK', zone: 'Europe/London' },
  { name: 'Paris, France', zone: 'Europe/Paris' },
  { name: 'Tokyo, Japan', zone: 'Asia/Tokyo' },
  { name: 'Sydney, Australia', zone: 'Australia/Sydney' },
] as const;

// ============================================================================
// Get Event Date String
// ============================================================================

/**
 * Generate event date string from ISO timestamp
 */
export function getEventDateString(isoString: string, timezone: string): string {
  return new Date(isoString).toLocaleString('en-US', {
    timeZone: timezone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric'
  });
}
