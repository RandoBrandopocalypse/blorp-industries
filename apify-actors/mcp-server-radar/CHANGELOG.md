# Changelog — mcp-server-radar

## 1.2 — 2026-11-30 (patch)
- Default run fixed: `mode` now defaults to `"all"` (snapshot) instead of `"new"` (alerts), and `maxResults` defaults to 100. With the old defaults a repeat run from the Console returned only the few servers that were new since the previous run (for example 1), which looked broken and would fail Apify's daily default-input test. Alerts still work exactly as before: pick `mode: "new"` with a `stateKey`. The run status message now says how many servers were new vs. matching.

## 1.1 — 2026-11-30
### Safety
- Per-host rate limiting on every request (shared `src/hardening.js`).
- Existing per-request timeouts and 429/5xx retries with `Retry-After` kept; the new layer never retries past the caller's own timeout.
- `maxRunSeconds` hard stop (30–3600, default 300) that saves partial results and exits cleanly.
- Input limits tightened: every integer input now has a minimum and maximum.
- Emails and phone numbers in free text are redacted.
- Webhook URLs must be https and cannot target private or local networks.
- Uncaught errors end the run with a plain-English status message.
### Quality
- Stable `recordId` on every item; duplicates within a run are dropped.
- Existing alert/state mode kept as-is (no second incremental layer).
- Uniform `scrapedAt` and `actorVersion` fields; documented dataset fields; new "All fields" view; `scrapedAt` added to existing views.
- `RUN_STATS` key-value record (requests, retries, duplicates, redactions) and `itemsWritten` added to `OUTPUT`.
### Store readiness
- README: who it is for, example input/output, output field table, safety and limits, FAQ.
- SEO title/description and category proposal in `STORE-LISTING.md`.
