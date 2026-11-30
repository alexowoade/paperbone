# Paperbone Core Engine - EARS Requirements

**Version:** 1.0.0  
**Status:** Frozen after Dec 1, 2026  
**Scope:** Domain-agnostic skeleton (no retail/event logic)

## 1. Functional Requirements

### 1.1 Blueprint Contract
- **FR-1.1:** The system shall define a generic `PaperBlueprint<TData, TTuple>` interface with:
  - `id: string` - unique blueprint identifier
  - `version: string` - semver string for migration tracking
  - `visionInstructions: string` - JSON-stringified instructions for vision processing
  - `pack(data: TData): TTuple` - converts domain data to canonical tuple format
  - `unpack(tuple: TTuple): TData` - converts canonical tuple back to domain data
  - `canonicalPayload(tuple: TTuple): string` - serialized string representation for QR encoding

### 1.2 Canvas Preprocessing
- **FR-1.2:** The system shall downscale phone camera photos to max 1,400px JPEG with file size under 400 KB
- **FR-1.3:** The system shall slice normalized bounding boxes `[ymin, xmin, ymax, xmax]` from images
- **FR-1.4:** The system shall automatically detect tall photos (aspect ratio > 2.2:1) and trigger strip splitting
- **FR-1.5:** The system shall use 10% vertical overlap and boundary deduplication for strip splitting

### 1.3 Multi-QR Packet Engine
- **FR-1.6:** The system shall compress blueprint tuples using lz-string
- **FR-1.7:** When payloads exceed ~1,600 characters (single-QR ceiling), split into indexed packets
- **FR-1.8:** Packets shall use format `SS1:X/Y:` where X is packet number, Y is total packets
- **FR-1.9:** Packets shall include a shared checksum for order-independent scanning

### 1.4 Zero-Backend Cryptography
- **FR-1.10:** The system shall implement WebCrypto HMAC/SHA-256 tagging
- **FR-1.11:** The system shall verify HMAC tags on received payloads
- **FR-1.12:** The system shall generate printable Key Cards (`#k=...`) for offline key transfer

### 1.5 Theme and Poster Rendering
- **FR-1.13:** The system shall extract 2-3 dominant colors from a 64x64 canvas
- **FR-1.14:** The system shall apply WCAG AA contrast normalization
- **FR-1.15:** The system shall export 9:16 WhatsApp Status cards
- **FR-1.16:** The system shall export printable counter/wall QR signs
- **FR-1.17:** The system shall export Staff/Gate Key Cards

## 2. Non-Functional Requirements

### 2.1 Performance
- **NFR-2.1:** Downscaling shall complete in <500ms on mobile devices
- **NFR-2.2:** QR encoding with compression shall complete in <200ms
- **NFR-2.3:** Key Card generation shall complete in <100ms

### 2.2 Compatibility
- **NFR-2.4:** All code shall run in modern browsers without backend dependencies
- **NFR-2.5:** All code shall support Safari, Chrome, Firefox, and Edge

### 2.3 Security
- **NFR-2.6:** HMAC keys shall never be exposed in DOM or logs
- **NFR-2.7:** All cryptographic operations shall use WebCrypto API

### 2.4 Maintainability
- **NFR-2.8:** Code shall be organized in a single `packages/core/` directory
- **NFR-2.9:** No retail or event logic shall be added to `packages/core/` after Dec 1, 2026

## 3. Domain Constraints

- **DC-3.1:** The core shall be completely domain-agnostic
- **DC-3.2:** Retail and event logic shall live solely in `apps/snapshop/` and `apps/snapflyer/`
- **DC-3.3:** The core shall provide interfaces and utilities, not concrete implementations
