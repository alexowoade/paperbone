# SnapShop - Requirements

**App Version:** 1.0.0  
**Core Version:** Frozen after Dec 1, 2026

## 1. Functional Requirements

### 1.1 Global Currency Support
- **FR-1.1:** Support all ISO 4217 currencies via Intl.NumberFormat minor-unit rules
  - 0 decimals: JPY, KRW, XOF, etc.
  - 2 decimals: USD, NGN, EUR, GBP, INR, KES, GHS, BRL, etc.
- **FR-1.2:** Parse shorthands: $12.50, 2.5k, 1.2m, /-, European 2.500,00, #2.5k
- **FR-1.3:** Guard # prefix: Only map to NGN when store currency is NGN OR paired with k multiplier
- **FR-1.4:** Validate currency symbols and ISO codes

### 1.2 Multi-QR Long Catalog
- **FR-1.5:** Automatically switch to numbered multi-QR cards when catalog exceeds ~1,600 chars
- **FR-1.6:** Support reassembly of scanned packets in any order
- **FR-1.7:** Display packet index (e.g., "1/3", "2/3", "3/3")

### 1.3 Exact-Diff Order Verifier
- **FR-1.8:** Parse pasted WhatsApp/SMS orders against published catalog
- **FR-1.9:** Surface exact line-level discrepancies (e.g., "Line 1 mismatch, you published $12.50, this order says $10"; in a naira store, ₦2,500 against ₦2,000)
- **FR-1.10:** Include one-tap Simulate Buyer Price Tamper button

### 1.4 Printed Staff Key Card
- **FR-1.11:** Export counter-safe card putting second shop attendant's phone on same signing key
- **FR-1.12:** Include key hex for manual entry
- **FR-1.13:** Support print-to-PDF and direct printing

### 1.5 WhatsApp + Zero-Data SMS Checkout
- **FR-1.14:** E.164 wa.me multi-item cart link
- **FR-1.15:** Compact GSM-7 sms: fallback with platform-safe ?body= / &body= parameters
- **FR-1.16:** Include same price-lock tag for buyers without mobile data

### 1.6 Visual Polish
- **FR-1.17:** "Stitched Market Ink" UI: emerald solid stitch for high confidence, amber dashed stitch for tap-to-fix
- **FR-1.18:** Two pre-parsed demos (food stall + clothing shop) with saved paper crops

## 2. Non-Functional Requirements

### 2.1 Performance
- **NFR-2.1:** Vision processing <2 seconds on mobile devices
- **NFR-2.2:** Price parsing <500ms
- **NFR-2.3:** QR generation <200ms

### 2.2 Compatibility
- **NFR-2.4:** Safari, Chrome, Firefox, Edge
- **NFR-2.5:** Android 9+, iOS 14+

### 2.3 Security
- **NFR-2.6:** All price-lock tags use HMAC-SHA-256
- **NFR-2.7:** Tampered orders rejected before checkout
- **NFR-2.8:** No credentials stored in localStorage

## 3. Domain-Specific Constraints

- **DC-3.1:** All retail logic lives in apps/snapshop/ only
- **DC-3.2:** Core engine provides blueprint, crypto, and rendering utilities
- **DC-3.3:** No changes to packages/core/ after Dec 1, 2026
