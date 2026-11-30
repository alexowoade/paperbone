# Paperbone Steering - Vision Router Rules

**Apply to files matching `workers/**`**

## Provider Priority
1. **Primary**: Groq, qwen/qwen3.8-27b (JSON mode, low reasoning effort)
2. **Fallback A**: Gemini API, gemini-3.5-flash-lite
3. **Fallback B**: OpenRouter free vision models
4. **Floor**: Local canvas Manual Tap-to-Fix

## Rate Limiting
- Groq: Max 30 RPM, 1,000 RPD, 8,000 TPM, 200,000 TPD
- Gemini: Free quota tier
- For tall menus, cap parallel calls at 2 strips or batch up to 3 strips

## Failover Triggers
- **Groq fails if**: 404 (retirement), 429 (rate limit), 500/503 (server error), timeout, invalid JSON
- **Gemini fails if**: Quota exceeded, provider error
- **Fallback B triggers if**: All remote providers unavailable

## Response Format
All vision responses must include:
- `type`: "price-list" or "event-flyer"
- `confidence`: 0.0-1.0
- `boundingBoxes`: Array of [ymin, xmin, ymax, xmax] normalized
- `text`: Extracted text content
- `metadata`: { timestamp, provider, model }

## Error Handling
- On failover, log provider change for debugging
- On all errors, return fallback to manual Tap-to-Fix
- Never fail silently; always return error message

## Testing
- Validate all vision responses with fast-check
- Run eval-vision.mjs on 60+ labeled images monthly
- Track precision/recall and failover latency
