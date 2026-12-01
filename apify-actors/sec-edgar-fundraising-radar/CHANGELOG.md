# Changelog — sec-edgar-fundraising-radar

## 1.1 — 2026-11-30
### Safety
- Per-host rate limiting on every request (shared `src/hardening.js`); arXiv 3 s, crates.io 1 s, SEC ~6/s spacing.
- Existing per-request timeouts and 429/5xx retries with `Retry-After` kept; the new layer never retries past the caller's own timeout.
- `maxRunSeconds` hard stop (30–3600, default 300) that saves partial results and exits cleanly.
- Input limits tightened: every integer input now has a minimum and maximum.
- Emails and phone numbers in free text are redacted.

- Neutral User-Agent; optional `contactEmail` input for the source fair-use policy (generic placeholder by default).

- Uncaught errors end the run with a plain-English status message.
### Quality
- Stable `recordId` on every item; duplicates within a run are dropped.
- New `onlyNewItems` + `stateKey` incremental mode (state kept in the named key-value store `sec-edgar-fundraising-radar-state`, capped at 50,000 IDs).
- Uniform `scrapedAt` and `actorVersion` fields; documented dataset fields; new "All fields" view; `scrapedAt` added to existing views.
- `RUN_STATS` key-value record (requests, retries, duplicates, redactions) and `itemsWritten` added to `OUTPUT`.
### Store readiness
- README: who it is for, example input/output, output field table, safety and limits, FAQ.
- SEO title/description and category proposal in `STORE-LISTING.md`.
