# SnapFlyer - Requirements

**App Version:** 1.0.0  
**Core Version:** Frozen after Dec 1, 2026

## 1. Functional Requirements

### 1.1 Landmark-Friendly Venue Pins
- **FR-1.1:** Store exact lat,lng coordinates alongside landmark text
- **FR-1.2:** Support offline-decoded Google Plus Codes (open-location-code)
- **FR-1.3:** "Open in Maps" should drop exact pin even without formal street addresses
- **FR-1.4:** Display landmark text with coordinates for user clarity

### 1.2 Flyer-Matched Theme
- **FR-1.5:** Extract colors from flyer image automatically
- **FR-1.6:** Pack extracted palette into #s= URL fragment for live event page
- **FR-1.7:** Event page should mirror the physical poster's color scheme
- **FR-1.8:** Extract 2-3 dominant colors from 64x64 canvas

### 1.3 Diaspora Timezone Banner
- **FR-1.9:** Store event ISO timestamp with IANA timezone (e.g., Africa/Lagos)
- **FR-1.10:** Display clear guest-local conversion banner when Intl.DateTimeFormat().resolvedOptions().timeZone differs
- **FR-1.11:** Show original timezone + local conversion in readable format

### 1.4 RFC 5545 Byte-Accurate .ics Generator
- **FR-1.12:** Strict 75-octet (bytes, not characters) line folding with \r\n
- **FR-1.13:** Never split multi-byte UTF-8 characters (₦ = E2 82 A6)
- **FR-1.14:** Use TextEncoder iterating over Unicode code points
- **FR-1.15:** Support iOS/Android/Outlook calendar compatibility; every VEVENT carries a DTEND, defaulting to 2 hours after DTSTART when the flyer gives no end time

### 1.5 Gate Mode (Haptics + Audio + Same-Browser Key Guard)
- **FR-1.16:** navigator.vibrate([60]) + ascending Web Audio chime on valid pass
- **FR-1.17:** [120, 60, 120] + low buzz on tampered/duplicate passes
- **FR-1.18:** Mute toggle for gate mode
- **FR-1.19:** Detect in-app WebViews (WhatsApp/Instagram) and prompt to load in main browser
- **FR-1.20:** localStorage match between gate pass and main browser

### 1.6 WhatsApp RSVP + Verifiable Check-In Tag
- **FR-1.21:** Reuse core integrity module for RSVP message tagging
- **FR-1.22:** Offline gate verification supported
- **FR-1.23:** Check-in tags should survive WhatsApp compression

## 2. Non-Functional Requirements

### 2.1 Performance
- **NFR-2.1:** Color extraction <500ms on mobile
- **NFR-2.2:** .ics generation <200ms
- **NFR-2.3:** Gate mode haptics <50ms response

### 2.2 Compatibility
- **NFR-2.4:** Safari, Chrome, Firefox, Edge
- **NFR-2.5:** Android 9+, iOS 14+

### 2.3 Security
- **FR-2.6:** Gate keys never stored in localStorage (use ephemeral session)
- **FR-2.7:** Duplicate check via event + guest ID combination

## 3. Domain-Specific Constraints

- **DC-3.1:** All event logic lives in apps/snapflyer/ only
- **DC-3.2:** Core engine provides theme extraction, .ics generation utilities
- **DC-3.3:** No changes to packages/core/ after Dec 1, 2026
