# Paperbone Steering - Invariants

**Always apply these rules:**

## Zero-Backend Architecture
- All code in `packages/core/` must run in the browser without backend dependencies
- No server-side rendering, no Node.js, no Python, no Ruby
- All cryptographic operations use WebCrypto API
- All data storage uses localStorage or IndexedDB

## Origin Isolation
- Merchant/Organizer Studio (`studio.`) and Public Viewer (`view.`) must use separate origins
- Signing keys and gate keys must never be accessible from viewer origin
- Use separate Cloudflare Pages origins for studio and viewer

## Mobile UX Requirements
- All QR codes must be scannable with WhatsApp compressed images
- All images must be optimized for mobile network conditions (<400KB)
- All UI elements must be touch-friendly (min 44px touch targets)
- All text must be readable on small screens (min 14px font size)

## QR Code Budget
- Single QR payloads must not exceed 1,600 characters
- Multi-QR packets use indexed format: `SS1:X/Y:<payload><checksum>`
- All QR codes must use error correction level M (15% recovery)

## Visual Requirements
- All contrast ratios must meet WCAG AA (4.5:1 minimum)
- All images must be optimized for WhatsApp Status (9:16, max 1080px)
- All posters must include visible QR code with decorative border

## Security Requirements
- All cryptographic keys must be generated using WebCrypto
- HMAC verification must use constant-time comparison
- No secrets in URLs, logs, or DOM
