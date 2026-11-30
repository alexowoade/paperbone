# Paperbone

**Skeleton Crew Entry - Kiroween 2026**

> "One lean, zero-backend Paper-to-Protocol skeleton powering two completely different mobile apps, with zero edits to core."

## Overview

Paperbone is a domain-agnostic core engine that converts paper documents into verifiable digital protocols using QR codes and cryptographic verification. It powers two distinct applications:

- **SnapShop**: Shelf/Price List → Store + Price-Lock
- **SnapFlyer**: Printed Flyer → Event + .ics + Gate Mode

## Architecture

```
paperbone/
├── packages/core/          # FROZEN AFTER DEC 1 - Domain-agnostic skeleton
├── apps/
│   ├── snapshop/          # App 1: Global Commerce + Five Limbs
│   ├── snapflyer/         # App 2: Event Management + Gate Mode
│   └── _template/         # Minimal blueprint for new apps
├── workers/parse-paper.ts # Groq + Gemini vision router
├── .kiro/                 # Kiro CLI configuration
└── powers/paperbone-builder/ # Visual MCP tools
```

## Quick Start

```bash
# Install dependencies
npm install

# Build core module
cd packages/core && npm install && npm run build

# Create new app from template
npm run scaffold -- newapp

# Run tests
npm test
```

## Features

- **Zero-Backend**: All logic runs in browser, no server required
- **Multi-QR Support**: Automatic splitting of long payloads
- **Cryptographic Verification**: HMAC-SHA-256 tags for tamper detection
- **Visual QR**: Optimized for WhatsApp Status compression
- **Offline Key Transfer**: Printable Key Cards (#k=... format)

## Status

- **Core Engine**: Frozen after Dec 1, 2026
- **SnapShop**: Ready for testing
- **SnapFlyer**: Under development

## Testing

```bash
# Run all tests
npx vitest run

# Run with coverage
npx vitest run --coverage
```

## License

MIT License - See LICENSE file for details.

## Submission

- **Devpost**: [paperbone-devpost-link]
- **Live Demo**: [paperbone-live-url]
- **GitHub**: [paperbone-repo-url]
- **YouTube Demo**: [paperbone-demo-url]
