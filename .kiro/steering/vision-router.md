# Paperbone Steering - Vision Router Rules

**Apply to files matching `workers/**`**

## Provider Priority
1. **Primary**: Gemini API, gemini-3.5-flash-lite
2. **Fallback A**: Gemini API, gemini-3.8-flash
3. **Fallback B**: OpenRouter free vision (nvidia/nemotron-3.5-super-vl:free)
4. **Floor**: Local canvas Manual Tap-to-Fix (worker returns 503)

Both Gemini tiers use `GEMINI_API_KEY`, sent in the `x-goog-api-key` header. OpenRouter uses `OPENROUTER_API_KEY`. A tier whose key is not set is skipped.

Fallback B is slow (56 to 82 s per image in testing) and less accurate on prices than Gemini. `google/gemini-2.0-flash-exp:free` is retired on OpenRouter (404).

## Rate Limiting
- Gemini: Free quota tier, shared by both Gemini tiers (same key)
- For tall menus, cap parallel calls at 2 strips or batch up to 3 strips

## Failover Triggers
- **Any tier fails if**: its key is not set, any non-2xx response (e.g. 429 quota, 404 retired model, 5xx), network error, or a reply that is not valid JSON in the response format below
- **Fallback A triggers if**: the primary Gemini model fails
- **Fallback B triggers if**: both Gemini models fail
- **Floor triggers if**: all remote providers fail

## Response Format
The worker's prompt and response shape match `scripts/eval-vision.mjs` (eval version `items-only-v1`). Change both together.

All vision responses must include:
- `type`: "price-list" or "event-flyer"
- `confidence`: 0.0-1.0
- `currency`: ISO 4217 code or null
- `items`: Array of { name, price } for price lists, menus and receipts; price in major units, or null when unreadable; [] for flyers
- `event`: { title, date, venue } for flyers (each string or null); null for price lists
- `metadata`: { timestamp, provider, model }

Responses no longer include `boundingBoxes` or `text`. The worker only ever returned `boundingBoxes: []`, and no client code reads either field.

## Error Handling
- On failover, log provider change for debugging
- On all errors, return fallback to manual Tap-to-Fix
- Never fail silently; always return error message

## Testing
- Validate all vision responses with fast-check
- Run eval-vision.mjs on 60+ labeled images monthly
- Track precision/recall and failover latency
