# Paperbone Steering - Vision Router Rules

**Apply to files matching `workers/**`**

## Provider Priority
1. **Primary**: Gemini API, gemini-3.5-flash-lite
2. **Fallback A**: Gemini API, gemini-3.8-flash
3. **Fallback B**: Gemini API, gemini-3.5-flash-lite, on the second key `GEMINI_API_KEY_2`
4. **Floor**: Local canvas Manual Tap-to-Fix (worker returns 503)

The primary and Fallback A use `GEMINI_API_KEY`. Fallback B uses `GEMINI_API_KEY_2`, a different key with its own free quota. Keys are sent in the `x-goog-api-key` header. A tier whose key is not set is skipped.

OpenRouter is no longer in the cascade. It was slow (56 to 82 s per image in testing) and less accurate on prices than Gemini.

## Rate Limiting
- Gemini: Free quota tier. The primary and Fallback A share the quota of `GEMINI_API_KEY`; Fallback B has the separate quota of `GEMINI_API_KEY_2`
- For tall menus, cap parallel calls at 2 strips or batch up to 3 strips

## Failover Triggers
- **Any tier fails if**: its key is not set, any non-2xx response (e.g. 429 quota, 404 retired model, 5xx), network error, or a reply that is not valid JSON in the response format below
- **Fallback A triggers if**: the primary Gemini model fails
- **Fallback B triggers if**: both tiers on `GEMINI_API_KEY` fail
- **Floor triggers if**: all three Gemini tiers fail

## Response Format
The worker's prompt and response shape match `scripts/eval-vision.mjs` (eval version `event-times-v1`). Change both together.

All vision responses must include:
- `type`: "price-list" or "event-flyer"
- `confidence`: 0.0-1.0
- `currency`: ISO 4217 code or null
- `items`: Array of { name, price } for price lists, menus and receipts; price in major units, or null when unreadable; [] for flyers
- `event`: { title, date, startTime, endTime, timezone, venue } for flyers (each string or null; `date` may be a range as printed, `timezone` is a valid IANA zone); null for price lists
- `metadata`: { timestamp, provider, model }

Responses no longer include `boundingBoxes` or `text`. The worker only ever returned `boundingBoxes: []`, and no client code reads either field.

## Prescription mode (SnapDose)
- A request with the form field `kind=prescription` uses `PRESCRIPTION_PROMPT` and returns `type: "prescription"`, `confidence` and `medications`: an array of { name, strength, dose, frequency, instructions, duration }, each the printed text or null. Any other `kind` value is a 400.
- The prompt asks the model to transcribe only. It must not expand abbreviations, change doses, add medicines, or return patient or prescriber details. Interpretation happens in `apps/snapdose/src/utils/schedule.ts`.
- The same tiers and failover apply. A reply in the price-list shape counts as a failed tier.
- This prompt is not covered by `scripts/eval-vision.mjs` yet; labelled SAMPLE prescriptions are needed first. Never add a real patient's prescription to `eval-images/`.
- `https://snapdose-studio.pages.dev`, `http://localhost:3003` and `http://127.0.0.1:3003` are allowed origins. The SnapDose viewer (`snapdose-view.pages.dev`) is not: it only shows shared schedules.
## Error Handling
- On failover, log provider change for debugging
- On all errors, return fallback to manual Tap-to-Fix
- Never fail silently; always return error message

## Testing
- Validate all vision responses with fast-check
- Run eval-vision.mjs on 60+ labeled images monthly
- Track precision/recall and failover latency
