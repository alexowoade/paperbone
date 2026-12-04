# Paperbone

**Skeleton Crew Entry - Kiroween 2026**

> "One lean, zero-backend Paper-to-Protocol skeleton powering three completely different mobile apps, with zero edits to core."

## Overview

Paperbone is a domain-agnostic core engine that converts paper documents into verifiable digital protocols using QR codes and cryptographic verification. It powers three distinct applications:

- **SnapShop**: Shelf/Price List → Store + Price-Lock
- **SnapFlyer**: Printed Flyer → Event + .ics + Gate Mode
- **SnapDose**: Prescription → Medication schedule + .ics + reminders

## Architecture

```
paperbone/
├── packages/core/          # FROZEN AFTER DEC 1 - Domain-agnostic skeleton
├── apps/
│   ├── snapshop/          # App 1: Global Commerce + Five Limbs
│   ├── snapflyer/         # App 2: Event Management + Gate Mode
│   ├── snapdose/          # App 3: Prescription to medication schedule
│   └── _template/         # Minimal blueprint for new apps
├── workers/parse-paper.ts # Gemini vision router (two keys)
├── .kiro/                 # Kiro CLI configuration
└── powers/paperbone-builder/ # Visual MCP tools
```

## Quick Start

```bash
# Clone the repository
git clone https://github.com/alexowoade/paperbone.git
cd paperbone

# Install dependencies for core module
cd packages/core
npm install

# Install dependencies for app (e.g., snapshop)
cd ../apps/snapshop
npm install

# Build core module
cd ../../packages/core
npm run build

# Run tests
npm test
```

## Features

- **Zero-Backend**: All logic runs in browser, no server required
- **Multi-QR Support**: Automatic splitting of long payloads
- **Cryptographic Verification**: HMAC-SHA-256 tags for tamper detection
- **Visual QR**: Optimized for WhatsApp Status compression
- **Offline Key Transfer**: Printable Key Cards (#k=... format)
- **Vision Router**: Gemini-primary with Gemini Flash and second-key Gemini failover
- **Tap-to-Fix**: Edit, add and delete what the vision router read, or type it in when it fails

## Core Engine Modules

### Canvas Processing
- `canvas/downscale.ts` - Resize images to max 1,400px, <400KB
- `canvas/crop.ts` - Extract bounding boxes from images
- `canvas/slice.ts` - Auto-split tall images into overlapping strips

### Multi-QR Packet Engine
- `qrcode/compress.ts` - LZ-String compression for efficient encoding
- `qrcode/split.ts` - Split payloads into indexed packets (SS1:X/Y:...)
- `qrcode/merge.ts` - Order-independent reassembly of scanned packets

### Cryptography
- `crypto/hmac.ts` - WebCrypto HMAC-SHA-256 tagging and verification
- `crypto/keycard.ts` - Printable key card generation (#k=... format)

### Theme & Rendering
- `theme/extract.ts` - Dominant color extraction (k-means clustering)
- `theme/contrast.ts` - WCAG AA contrast normalization
- `theme/render.ts` - WhatsApp Status, print signs, key card rendering

## Kiro Features Used

| Feature | File |
|---------|------|
| EARS Specs + fast-check | `.kiro/specs/core-engine/` |
| Custom Agent | `.kiro/agents/app-builder.json` |
| SessionStart Hook | `.kiro/hooks/session-freeze-status.json` |
| Stop Hook | `.kiro/hooks/stop-require-green-tests.json` |
| Scoped Steering | `.kiro/steering/` |
| Visual Poster MCP | `powers/paperbone-builder/mcp-server.mjs` |

## Vision Router

The `workers/parse-paper.ts` Cloudflare Worker implements automatic failover:

1. **Primary**: Gemini API, gemini-3.5-flash-lite, key `GEMINI_API_KEY`
2. **Fallback A**: Gemini API, gemini-3.8-flash, key `GEMINI_API_KEY`
3. **Fallback B**: Gemini API, gemini-3.5-flash-lite, key `GEMINI_API_KEY_2` (a second key with its own free quota)
4. **Floor**: Local canvas Manual Tap-to-Fix (the worker returns 503)

Both keys are Cloudflare Worker secrets (`wrangler secret put`), sent to Gemini in the `x-goog-api-key` header. A tier whose key is not set is skipped.

With the optional form field `kind=prescription` (SnapDose), the worker uses a separate prescription prompt and returns `type: "prescription"`, `confidence` and `medications`. Without it, the worker returns `type`, `confidence`, `currency`, `items` (name and price, for price lists, menus and receipts), `event` (title, date or date range, start and end time, IANA time zone and venue, for flyers) and `metadata` (timestamp, provider, model). Its prompt and response shape match `scripts/eval-vision.mjs` (eval version `event-times-v1`), so the eval measures what the worker returns.

### Tap-to-Fix

After every scan, each app opens a Tap-to-Fix screen before anything is published. When the worker fails (including the 503 floor), the same screen opens empty, next to the photo, so the user can type the details in.

- **SnapShop**: each line is a tap-to-edit button. The user can change a name or price, add a missing line and delete a wrong one. Lines the worker read without a price are listed with the price left blank. Prices go through the store currency parser, so `2.5k`, `₦2,500` and `2.500,00` all work. Saving rebuilds the price list from the corrected lines, and the order verifier and price-lock tag then use the corrected prices.
- **SnapFlyer**: the event title, date, start time, end time, time zone and venue are tap-to-edit fields. Saving rebuilds the event page.
  - The date can be a range such as `15 Oct - 14 Dec 2026`. The first date is the start (DTSTART) and the last date is the end (DTEND), and the event page says which dates and times the .ics file uses.
  - Times such as `14H`, `14h30`, `14:00` or `2pm` are read in the event's own IANA time zone (for example `Europe/Brussels`). Only when the flyer gives no time at all does the event start at midnight and run 2 hours.
  - A date without a year is kept as printed text, with no calendar file.
- **SnapFlyer sharing**: the studio keeps the saved event in localStorage, so a reload restores it, and shows an event link for guests (`https://snapflyer-view.pages.dev/#e=...`, the event in the URL fragment). The viewer shows the event read-only, with Open in Maps (a Google Maps search for the venue text), RSVP on WhatsApp (`api.whatsapp.com/send` with the title, date, venue and link typed out) and Download .ics.

### SnapDose

`apps/snapdose` turns a photo of a printed prescription into a medication schedule page. It is a reading aid, not medical advice; every screen says so.

1. **Capture**: snap a prescription, or tap **Use the SAMPLE prescription** (`public/sample-prescription.jpg`). The sample is fictional and marked SAMPLE on its face; regenerate it with `npm run sample -w apps/snapdose`. Never use a real patient's document in a demo.
2. **Read**: the photo goes to the vision worker with `kind=prescription`. The worker only transcribes each medicine's name, strength, dose, frequency, instructions and duration as printed, and returns no patient or prescriber details.
3. **Check**: every medicine is a tap-to-edit card that says how the app read it (for example "3 times a day: 8:00 AM, 2:00 PM, 8:00 PM, for 7 days"). The user can fix, add and delete medicines, and must confirm they checked each one before the schedule appears.
4. **Schedule**: doses grouped by time of day, as-needed medicines listed apart with their interval and daily maximum, and any frequency the app cannot read listed under "Ask your pharmacist" instead of being scheduled.

Frequencies are interpreted by tested rules in `apps/snapdose/src/utils/schedule.ts` (OD, BD, TDS, QDS, mane, nocte, every N hours, 1-0-1 patterns, PRN), not by the model. Spec: `.kiro/specs/snapdose/requirements.md`.

5. **Saved on this device**: once confirmed, the schedule (the medicines as printed and the first day, no photo and no name) is kept in the studio's localStorage, so a reload reopens it. **Remove this schedule from this device** deletes it.
6. **Share with family or a carer**: a link to `https://snapdose-view.pages.dev/#d=...`, with Copy and Share on WhatsApp. The medicines travel in the URL fragment, so no server sees them. The viewer is read-only, stores nothing and never calls the vision worker. It works out the times again with the same rules, and shows the disclaimer.

7. **Dose reminders**: when the schedule is shown, SnapDose asks for notification permission. While SnapDose is open, it notifies each timed dose on the saved schedule ("Time for Amoxicillin 500 mg", "1 capsule · after food · 8:00 AM dose…"). The times come from the same rules as the schedule page; as-needed medicines never get timed reminders. Each dose is announced once, and doses missed by more than 10 minutes are not announced late. There is no push server, so reminders do not fire while the page is closed; the app says so and suggests a phone alarm. **Test reminder**, beside **Turn off reminders**, shows a notification at once through the same path as a dose reminder, so the user can check permission, sound and vibration.
8. **Calendar export**: **Download calendar** saves an .ics file with one daily repeating event per medicine and dose time (`RRULE:FREQ=DAILY;COUNT=<course days>`, so the sample's Amoxicillin is three series of 7, Omeprazole one of 14, Cetirizine one of 5), each with an alert at the dose time, so the phone's calendar can remind even when SnapDose is closed. The times come from the same rules as the schedule page. As-needed medicines are never put on a fixed time, and the page lists what was left out. A medicine with no printed end date is covered for 30 days. Times are floating local times, folded at 75 octets with CRLF. The file holds only medicine names, doses and instructions. As-needed medicines are never put on a fixed time, and the page lists what was left out. A medicine with no printed end date is covered for 30 days. Times are floating local times, folded at 75 octets with CRLF. The file holds only medicine names, doses and instructions.

Live: studio `https://snapdose-studio.pages.dev`, viewer `https://snapdose-view.pages.dev`. Locally, run `npm run dev -w apps/snapdose` on port 3003, which the vision worker allows.
## Testing

```bash
# Run all tests
npx vitest run

# Run with coverage
npx vitest run --coverage
```

## Project Status

- **Core Engine**: Initialized and frozen after Dec 1, 2026
- **SnapShop**: Built and live, with WhatsApp ordering and HMAC Price Lock
- **SnapFlyer**: Built and live, with .ics, Maps, and WhatsApp RSVP
- **SnapDose**: Built and live, with medication schedule, reminders, and .ics export
- **Template App**: Ready for scaffolding

## License

MIT License - See LICENSE file for details.

## Submission Links

- **Devpost**: https://devpost.com/software/paperbone
- **Live Demo**: https://snapshop-studio.pages.dev, https://snapflyer-studio.pages.dev, https://snapdose-studio.pages.dev
- **GitHub**: https://github.com/alexowoade/paperbone
- **YouTube Demo**: https://youtu.be/HRnOXCVI3PM

## Build Schedule

- **Nov 30**: Repository creation, core spec, scaffold
- **Dec 1**: Core implementation, freeze core
- **Dec 2**: SnapShop implementation, evidence tests
- **Dec 3**: SnapFlyer implementation, finalization
- **Dec 4**: Documentation, demo, submission
