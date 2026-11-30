# Paperbone Steering - Protocol Rules

**Apply to files matching `apps/**/protocols/**`**

## Global Currency Parsing
- Support all ISO 4217 currencies via Intl.NumberFormat minor-unit rules
- 0 decimals: JPY, KRW, XOF, etc.
- 2 decimals: NGN, USD, EUR, GBP, INR, KES, GHS, BRL, etc.
- Parse shorthands: 2.5k, 1.2m, /-, European 2.500,00, #2.5k
- Guard # prefix: Only map to NGN when store currency is NGN OR paired with k multiplier

## Multi-QR Packet Format
- Magic header: `SS1` (Paperbone Single-Stream v1)
- Packet format: `SS1:X/Y:<payload><checksum>`
  - X: Packet number (1-indexed)
  - Y: Total packets
  - checksum: SHA-256 first 16 hex chars
- Maximum 1,600 chars per QR (before compression)
- Order-independent scanning supported

## WhatsApp Status QR Survival
- Image must survive WhatsApp's JPEG recompression
- QR error correction level: M (15% recovery)
- Maximum dimension: 1,080px (height for 9:16 aspect)
- File size: <100KB for reliable transmission

## 75-Octet UTF-8 .ics Folding
- RFC 5545 requires line folding at 75 octets (bytes, not characters)
- Use TextEncoder to count bytes, not string length
- Never split multi-byte UTF-8 characters (e.g., ₦ = E2 82 A6)
- Line endings: \r\n (CRLF)
- Continuation lines start with space or tab

## HMAC Verification Protocol
- Algorithm: HMAC-SHA-256
- Key format: 32-char hex (16 bytes)
- Tag format: 16-char hex
- Always use constant-time comparison
- Reject tampered payloads immediately

## Key Card Format
- Magic: `#k=`
- Structure: `#k=<base64-encoded-key><8-char-checksum>`
- Checksum: Simple hash of key (first 8 hex chars)
- Printable format: 9:16 card with key hex visible
