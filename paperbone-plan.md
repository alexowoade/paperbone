# Paperbone, Master Execution Plan (Kiroween 2026: Skeleton Crew)

ADOPTED 2026-11-29 evening by user decision as the master plan. This version supersedes the previous SnapKit plan (Netlify, single QR, 4-byte salt price-lock, older Kiro hook names).

RENAMED 2026-11-29 evening by user decision: SnapKit to Paperbone. Paper is the input, bone is the skeleton, which fits Skeleton Crew. Snap Inc. claims SNAP KIT (USPTO serial 88001333, suspended, brand guidelines forbid similar names), so SnapKit is out. One existing Paperbone user is a small VFX and film studio in Poland, a different industry from software developer tools, so it is not a trademark problem like Snap Kit. Check Paperbone on Devpost and GitHub when creating the repo on Nov 30. App names inside Paperbone are SnapShop and SnapFlyer. Confirmed keep 2026-11-29 evening, user chose keep over PaperShop/PaperFlyer.

Open items carried with the adoption, do not treat as resolved:
- Name check: verify Paperbone has zero results on Devpost and is free on GitHub before creating the repo on Nov 30.
- Credits: the plan says request extra Kiro credits before Dec 1. Already done. 4,000 credits approved and redeemed Nov 28, under Additional credits, expiring Dec 31, 2026. Remove that step from the Nov 30 work.
- Model names unverified: Gemini gemini-3.8-flash to gemini-3.5-flash-lite, and the Groq qwen/qwen3.6-27b retirement claim in September 2026, have not been verified against Groq and Google docs. Verify before building the vision router on Dec 1.
- Kiro syntax: this plan uses Kiro CLI V3, SessionStart v1, and Stop v1. Check which syntax the Kiro on the PC actually accepts before Dec 1.
- Scope risk: this plan is larger than the previous plan in the same Nov 30 to Dec 3 window, while RungScope is also a main entry in the same window sharing the same 4,000 credits and the same PC. Build in priority order, core plus SnapShop first.

Track: Skeleton Crew ("Build a skeleton code template lean enough to be clear but flexible enough to support various use cases. Show us its versatility with two distinct applications from your foundation.")
Prize Stack Target: Overall Grand Prize ($30k / $20k / $10k) or Best Skeleton Crew ($5k) + Best Demo + Best Kiro Crew App + Blog Post + Social Blitz
Key Dates: Build Nov 30 to Dec 3, Kiro Credit Request Cutoff Dec 1, 2026 (already satisfied, see above), Hard Submission Cutoff Dec 4, 2026 at 2:00 PM PT (11:00 PM WAT), Judging Window Dec 16, 2026 to Jan 29, 2027

## 1. Repository Architecture (Lean Core + Standalone Apps + Active Template)
Keep packages/core/ strictly domain-agnostic so a judge can read it in five minutes, while isolating all retail and event logic inside two genuinely standalone application folders (each with its own package.json, index.html, vite.config.ts, and src/). Enable GitHub's Template repository toggle so developers can fork the skeleton in one click.

```
paperbone/
├── .kiro/
│   ├── specs/
│   │   ├── core-engine/                  # EARS requirements, design, tasks -> fast-check properties
│   │   ├── snapshop/                     # Commerce app spec
│   │   └── snapflyer/                    # Event app spec
│   ├── steering/
│   │   ├── invariants.md                 # inclusion: always (zero-backend, origin split, mobile UX)
│   │   ├── vision-router.md              # inclusion: fileMatch (workers/**)
│   │   └── protocols.md                  # inclusion: fileMatch (apps/**/protocols/**)
│   ├── agents/
│   │   └── app-builder.json              # Kiro CLI V3 agent: write apps/** only, deny packages/core/**
│   ├── hooks/
│   │   ├── session-freeze-status.json    # SessionStart: injects core freeze status & git SHA
│   │   └── stop-require-green-tests.json # Stop: runs Vitest + fast-check; feeds failures back
│   └── settings/
│       └── mcp.json                      # Connects local visual poster MCP server
├── powers/
│   └── paperbone-builder/
│       ├── SKILL.md                      # Workflow for scaffolding & validating new Paperbone apps
│       └── mcp-server.mjs                # Renders posters/key cards as base64 PNG image blocks
├── packages/
│   └── core/                             # FROZEN AFTER DEC 1, lean, zero retail/event logic
├── apps/
│   ├── snapshop/                         # Standalone App 1: Shelf/Price List -> Store + Price-Lock
│   ├── snapflyer/                        # Standalone App 2: Printed Flyer -> Event + .ics + Gate Mode
│   └── _template/                        # Minimal blueprint.ts + App.tsx + round-trip test
├── workers/
│   └── parse-paper.ts                    # Cloudflare Worker: Groq primary + cross-provider failover
├── scripts/
│   ├── scaffold-app.mjs                  # `npm run scaffold -- <name>` copies apps/_template/
│   └── eval-vision.mjs                   # 30+ image/app vision benchmark runner (TPD-paced)
├── evidence/
│   ├── vision-eval.md                    # Precision/recall & fallback latency across 60+ images
│   └── whatsapp-status-test.md           # Phone A Status post -> Phone B screenshot -> QR decode proof
├── docs/
│   └── field-study-plan.md               # Target cohorts, methodology, and 5 measurable KPIs
└── LICENSE                               # MIT License (visible in GitHub About)
```

## 2. Core vs. App Responsibility Split
Lean Skeleton (packages/core/, Frozen After Dec 1)
- Blueprint Contract: Generic PaperBlueprint<TData, TTuple> interface (id, version, visionInstructions, pack, unpack, canonicalPayload).
- Canvas Preprocessor and BBox Cropper: Downscales phone camera photos client-side (max 1,400px JPEG, under 400 KB), slices normalized [ymin, xmin, ymax, xmax] paper thumbnails for visual Tap-to-Fix verification, and triggers parallel strip splitting automatically on tall photos (aspect ratio taller than 2.2:1, 10% vertical overlap, boundary deduplication).
- Stateless #s= URL Codec + Multi-QR Packet Engine: Compresses blueprint tuples with lz-string. When payloads exceed the single-QR scannability ceiling (~1,600 chars), splits the stream into indexed packets (SS1:1/3:..., SS1:2/3:...) with a shared checksum for order-independent scanning (Scanned X of Y).
- Zero-Backend Cryptographic Keying: WebCrypto HMAC/SHA-256 tagger/verifier plus a Printable Key Card (#k=...) generator and scanner to transfer the same signing key to another device offline.
- Theme and Poster Renderer: Extracts 2 to 3 dominant colors on a 64x64 canvas with WCAG AA contrast normalization, and exports client-side 9:16 WhatsApp Status cards, printable counter/wall QR signs, and Staff/Gate Key Cards.

App 1: apps/snapshop/ (Global Commerce + Five Limbs)
- Global Currency and Shorthand Parser: Supports all ISO 4217 currencies via Intl.NumberFormat minor-unit rules (0 decimals for JPY/KRW/XOF, 2 for USD/NGN/EUR/GBP/INR/KES/GHS/BRL, etc.), with US dollars as the default store currency. Reads $12.50, US$12.50, 2.5k, 1.2m, /-, European 2.500,00, and naira forms such as ₦2,500, #2.5k and N2500. Guards # to NGN only when store currency is NGN or paired with a k multiplier so #2 Combo on a USD menu never misfires.
- Multi-QR Long Catalog Support: Automatically switches long price lists to numbered multi-QR cards and reassembles them in any scan order.
- Exact-Diff Order Verifier: Parses pasted WhatsApp/SMS orders against the published catalog and surfaces exact line-level discrepancies: "Line 1 mismatch, you published $12.50, this order says $10." (A naira stall sees the same in naira: ₦2,500 against ₦2,000.) Includes a one-tap Simulate Buyer Price Tamper button for judges.
- Printed Staff Key Card: Exports a counter-safe card putting a second shop attendant's phone on the exact same signing key.
- WhatsApp + Zero-Data SMS Checkout: E.164 wa.me multi-item cart alongside a compact GSM-7 sms: fallback (platform-safe ?body= / &body=) carrying the same price-lock tag for buyers without mobile data.
- Visual Polish and Instant Demos: "Stitched Market Ink" UI (emerald solid stitch for high confidence, amber dashed stitch for tap-to-fix) plus two pre-parsed demos (food stall + clothing shop) with saved paper crops.

App 2: apps/snapflyer/ (Built With Zero Edits to packages/core/)
- Landmark-Friendly Venue Pins: Stores exact lat,lng coordinates or offline-decoded Google Plus Codes (open-location-code) alongside landmark text so Open in Maps drops an exact pin even without formal street addresses.
- Flyer-Matched Theme: Packs the flyer's extracted hex palette into #s= so the live event page mirrors the physical poster automatically.
- Diaspora Timezone Banner: Stores event ISO timestamp + IANA zone (e.g., Africa/Lagos) and displays a clear guest-local conversion banner whenever Intl.DateTimeFormat().resolvedOptions().timeZone differs.
- RFC 5545 Byte-Accurate .ics Generator: Uses TextEncoder iterating over Unicode code points to fold lines strictly at 75 octets (bytes) with \r\n, ensuring 3-byte UTF-8 symbols like ₦ (E2 82 A6) or emojis never split mid-character and break iOS/Android/Outlook calendars.
- Gate Mode (Haptics + Audio + Same-Browser Key Guard): Triggers navigator.vibrate([60]) + ascending Web Audio chime on valid passes, and [120, 60, 120] + low buzz on tampered or duplicate passes (with mute toggle). Detects in-app WebViews (WhatsApp/Instagram) and prompts ushers to load the Printed Gate Key Card inside the same main browser (Chrome/Safari) that will open guest passes so localStorage matches.
- WhatsApp RSVP + Verifiable Check-In Tag: Reuses the core integrity module directly to tag RSVP messages for offline gate verification.

## 3. Vision Router, Security Headers and Hosting (Built Through Jan 29)
Groq-Primary Vision Cascade (workers/parse-paper.ts)
Groq's free tier on qwen/qwen3.8-27b delivers LPU speed but enforces org-wide caps of 30 RPM, 1,000 RPD, 8,000 TPM, and 200,000 TPD. Because it sits in Groq's preview tier (where qwen/qwen3.6-27b was retired in September 2026) and judging runs through January 29, 2027, wire automatic cross-provider failover from day one:

| Tier | Provider and Model | Config and Guardrail | Failover Trigger |
|---|---|---|---|
| 1 (Primary) | Groq, qwen/qwen3.8-27b | JSON mode, low reasoning effort to save TPM. For tall menus, cap parallel calls at 2 strips or batch up to 3 strips in one multi-image call to stay under 8,000 TPM. | 404 (retirement), 429, 500/503, timeout, invalid JSON. |
| 2 (Fallback A) | Gemini API, gemini-3.8-flash to gemini-3.5-flash-lite | Free quota tier, handles 3+ parallel overflow strips cleanly when Groq hits 8,000 TPM. | Gemini quota or provider error. |
| 3 (Fallback B) | OpenRouter free vision | Cross-provider safety net (:free vision models). | All remote providers unavailable. |
| 4 (Offline Floor) | Local canvas Manual Tap-to-Fix | Full manual entry over cropped photo + instant pre-parsed demo fixtures. | (none) |

Origin Isolation and Hosting (Cloudflare Pages + Workers)
Host on Cloudflare Pages + Workers (unlimited free static requests + 100k Worker requests/day) instead of Netlify Free's 300-credit monthly cap so two origins plus daily judging-window probes stay 100% online through January 29.
- Two Separate Origins: Deploy the Merchant/Organizer Studio (studio) and Public Viewer (view) on separate Cloudflare Pages origins so untrusted #s= viewer URLs can never read signing or gate keys stored in Studio localStorage.
- Strict Security Headers (_headers on both origins):
  - Content-Security-Policy (strict default-src 'self', data/blob allowed only for local canvas/QR rendering, connect-src restricted to your Worker origin).
  - Referrer-Policy: no-referrer (prevents #s= or #k= fragments from leaking).
  - X-Content-Type-Options: nosniff
  - Permissions-Policy: camera=(self), geolocation=(), microphone=()

## 4. Kiro Feature-to-Proof Matrix
Every Kiro feature owns a non-trivial engineering job backed by an auditable file in the repository (aligned with Kiro CLI V3 and v1 Hooks syntax):

| Kiro Feature | Job in Paperbone | Proof File(s) |
|---|---|---|
| EARS Specs + fast-check Properties | Formal specs driving 1,000-case property tests: global currency parsing ($12.50, #2.5k), multi-QR split/join, 75-octet UTF-8 .ics folding (₦-safe), and price-lock tamper rejection. | .kiro/specs/{core-engine,snapshop,snapflyer}/ + **/*.prop.test.ts |
| Custom Agent (apps/** only) | Kiro CLI V3 app-builder agent using capability-based permissions rules allowing fs_write on apps/** and explicitly denying packages/core/** (deny overrides allow). | .kiro/agents/app-builder.json |
| SessionStart Hook | Canonical SessionStart v1 trigger printing whether packages/core/ is frozen, its frozen commit SHA, and test suite status into agent context. | .kiro/hooks/session-freeze-status.json |
| Stop Hook | Canonical Stop v1 trigger (replacing legacy agentStop) running npx vitest run at turn end and returning failing test output to the agent so it must resolve failures before stopping. | .kiro/hooks/stop-require-green-tests.json |
| Scoped Steering | always invariants (origin isolation, zero-backend, QR budgets) + fileMatch rules for Groq/Gemini failover, global currency rules, and .ics octet folding. | .kiro/steering/{invariants,vision-router,protocols}.md |
| Visual Poster MCP Tool | Local Node MCP server returning rendered base64 PNG image blocks (9:16 Status Flyer, Staff/Gate Key Card, Multi-QR sheet) so the agent visually inspects layout, margins, and contrast. | powers/paperbone-builder/mcp-server.mjs + .kiro/settings/mcp.json |
| Kiro Crew Daily Watchdog | Daily cron check hitting both live Cloudflare origins, demo #s= decodes, and the vision failover health check from Dec 16 to Jan 29. Hosted in a separate public repo under your GitHub account to also target the Best Kiro Crew App bonus. | Separate paperbone-crew-watchdog repo linked on Devpost |

## 5. Evidence Suite
- WhatsApp Status QR Survival Test (evidence/whatsapp-status-test.md): Post a generated 9:16 SnapShop Status card and SnapFlyer poster to WhatsApp Status on Phone A, screenshot both on Phone B (subjecting them to WhatsApp's real JPEG recompression), and decode both inside Paperbone. Commit the screenshots, payload byte counts, QR error-correction level (M vs Q), and pass/fail logs.
- Vision Benchmark on 30+ Images per App (scripts/eval-vision.mjs to evidence/vision-eval.md): Curate 30+ labeled SnapShop photos (dollar menus, other global currencies, handwritten #2.5k/N2500 naira boards, tall multi-strip price lists, low-light shots) and 30+ labeled SnapFlyer photos (event posters, landmark venues, multi-day flyers). Pace Groq requests (~25s spacing or split SnapShop on Dec 2 and SnapFlyer on Dec 3) so the 60+ image run stays cleanly under Groq's 200,000 TPD free cap. Record precision, recall, price-edit rate, and failover latency.
- Field-Study Plan (docs/field-study-plan.md): Crisp, honest 1-page study protocol defining target cohorts (informal WhatsApp stall vendors and local event organizers/ushers) and five measurable KPIs: time-to-live-store, OCR manual correction rate, QR scan success under glare/WhatsApp compression, price-tamper catch rate, and zero-data SMS completion rate.

## 6. Day-by-Day Build Schedule (Nov 30 to Dec 4)
| Date | Core Deliverables | Hard Verification Gate |
|---|---|---|
| Mon, Nov 30 | Create public GitHub repo (enable Template repository + MIT License). Scaffold workspaces (packages/core, apps/snapshop, apps/snapflyer, apps/_template, workers/parse-paper.ts). Commit .kiro/steering/, .kiro/agents/app-builder.json, SessionStart + Stop hooks, and run Spec Mode for core-engine + snapshop. Request extra Kiro credits before Dec 1 cutoff. | Standalone smoke test confirms Groq qwen/qwen3.8-27b + Gemini fallback return valid JSON + [0..1000] bounding boxes on both a printed price list ($12.50, plus a #2.5k/N2500 naira board) and an event flyer. |
| Tue, Dec 1 | Build all modules in packages/core/ (blueprint contract, strip slicer + bbox cropper, multi-QR codec, HMAC + Key Card #k=, palette + 9:16 poster renderer) and powers/paperbone-builder/mcp-server.mjs. Build apps/snapshop/ (global currency parser, exact-diff Order Verifier, Staff Key Card, WhatsApp + SMS checkout, 2 demos). Write fast-check property suite. | Stop hook passes 100% green on all Vitest + fast-check properties. Tag commit and freeze packages/core/ (write frozen SHA into SessionStart hook). |
| Wed, Dec 2 | Switch strictly to the app-builder agent (apps/** only). Run Spec Mode for snapflyer and build apps/snapflyer/ with zero edits to packages/core/ (Plus Codes/coords, flyer colors, diaspora timezones, 75-octet .ics folder, Gate Mode haptics/audio + same-browser check). Run npm run scaffold smoke test on _template/. Deploy separate Studio and Viewer origins + Worker to Cloudflare with strict security headers. | Run Phone A to WhatsApp Status to Phone B screenshot to decode survival test and commit to evidence/whatsapp-status-test.md. Run SnapShop batch (30+ images) of eval-vision.mjs. Freeze feature code. |
| Thu, Dec 3 | Run SnapFlyer batch (30+ images) of eval-vision.mjs and publish evidence/vision-eval.md. Finalize docs/field-study-plan.md. Record and edit the under-3-minute public YouTube demo using real phone footage. Build and push the separate paperbone-crew-watchdog repo for daily judging checks. | Demo under 2:50, public on YouTube, no copyrighted audio, real phone footage verified. Run git log --stat apps/snapflyer/ packages/core/ proving zero core edits. |
| Fri, Dec 4 (Buffer) | Publish Bonus Blog post and #KiroweenHackathon26 Social Blitz post. Verify root /.kiro/ is committed, MIT badge displays in GitHub About, both Cloudflare origins load cleanly in incognito, and failover endpoint responds. Submit on Devpost hours before 2:00 PM PT (11:00 PM WAT). | All Devpost links, repo checks, live URLs, and watchdog cron verified green. |

Note on the schedule: the standing rule is submit Dec 3, a day before the deadline. Dec 4 in this plan is listed as the submit day in the table, which conflicts with that rule. Keep Dec 3 as submit-by, Dec 4 as buffer only, unless the user explicitly changes the standing rule.

## 7. Under-3-Minute Demo Shot List (Target: 2:45)
- 0:00 to 0:20, The Skeleton Thesis: Show the repo layout (packages/core/, apps/snapshop/, apps/snapflyer/, apps/_template/) and state the premise: "One lean, zero-backend Paper-to-Protocol skeleton powering two completely different mobile apps, with zero edits to core."
- 0:20 to 1:10, Live Phone Demo: SnapShop: Snap a real dollar price sheet ($12.50 Jollof Rice; a #2.5k/N2500 naira board works the same way), Groq returns cropped prices in ~1 second, show 9:16 WhatsApp Status flyer and Staff Key Card, place an order (showing both WhatsApp and zero-data SMS), climax: tamper with a price from $12.50 to $10 and watch the Exact-Diff Verifier catch it instantly.
- 1:10 to 1:55, Live Phone Demo: SnapFlyer: Snap a printed event flyer, watch the event page adopt the flyer's colors and diaspora timezone banner, tap Add to Calendar (mentioning 75-octet UTF-8 .ics folding) + Open in Maps (Plus Code pin), scan a guest pass in Gate Mode (audible chime + haptic buzz).
- 1:55 to 2:45, Auditable Kiro Proof: Show SessionStart reporting frozen core SHA, app-builder denying a test write to packages/core/, the Visual Poster MCP returning a PNG for agent inspection, Stop hook enforcing green fast-check tests, and git log confirming zero commits touched packages/core/ while building SnapFlyer.

## Previous version, superseded
The previous SnapKit plan used Netlify (static sites + Netlify Function parse-paper.ts as Groq proxy + Service Worker offline shell), a single-QR sub-1,800 character budget with no multi-QR, a 4-byte vendor salt price-lock, older Kiro hook names (Agent Hook sync-codec-on-schema-edit, Command Hook verify-invariants, PreToolUse Guard protect-budget), and no vision router, no evidence suite, and no watchdog repo. That version is superseded by this master plan, except the standing rules still apply: submit Dec 3, both GitHub and live links on the Devpost page, freeze after submit until judging and winners are done, and do not reuse SpecToCart code directly. Paperbone must be newly built during the Kiroween submission period (Oct 30 to Dec 4, 2026).
