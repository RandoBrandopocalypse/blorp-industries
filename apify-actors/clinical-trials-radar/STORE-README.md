# ClinicalTrials.gov Recruiting Trials & Sponsor Lead Radar

Search **currently recruiting** (and optionally other-status) clinical studies from the **official ClinicalTrials.gov v2 API**. Filter by condition, intervention, sponsor, phase, and country. Every result is a clean structured record with the NCT ID, brief title, status, phases, lead sponsor and sponsor class, conditions, interventions, enrollment, dates, site count, countries, and a **direct study URL**. No API key, no login, no HTML scraping.

Put it on a schedule to watch new recruiting trials for a condition or a sponsor, or run a one-shot search for Phase 3 studies in the United States.

## Why this one
- **Official public API only.** `GET https://clinicaltrials.gov/api/v2/studies`. No site HTML, no unofficial scrapers, no key.
- **Filters that matter for CROs, sites, medical-affairs, and vendor-sales teams:**
  - `condition`: official `query.cond` (e.g. diabetes, breast cancer)
  - `intervention`: official `query.intr` (e.g. pembrolizumab)
  - `sponsor`: official `query.spons` (e.g. Pfizer, National Cancer Institute)
  - `status`: `RECRUITING` (default), plus not-yet-recruiting, enrolling by invitation, completed, and others
  - `phase`: Early Phase 1 through Phase 4
  - `country`: `United States`, `US`, `United Kingdom`, and other names/aliases
  - `maxResults`: default 50, cap 1,000
- **Does not hang.** Every HTTP call uses `AbortController` (default 10s). The whole search has an outer timeout (default 20s).
- **Recently updated first** by default (`sort=LastUpdatePostDate:desc`).

## Quick starts
**Currently recruiting studies (the default — equivalent to `{}`):**
```json
{}
```
**Recruiting Phase 3 diabetes trials in the United States:**
```json
{ "condition": "diabetes", "phase": ["PHASE3"], "country": "US", "maxResults": 50 }
```
**Recruiting trials for a drug, any country:**
```json
{ "intervention": "pembrolizumab", "status": ["RECRUITING"], "maxResults": 100 }
```
**All recruiting studies sponsored by Pfizer:**
```json
{ "sponsor": "Pfizer" }
```

## How the filters combine
All filters are ANDed and passed to the official API. `country` accepts common aliases (`US` → United States, `UK` → United Kingdom). `phase` accepts `PHASE3`, `Phase 3`, or `3`. Observational studies with no phase are included only when you leave `phase` empty.

## Output (one dataset item per study)
`nctId, briefTitle, status, phases[], leadSponsor, sponsorClass, conditions[], interventions[], enrollmentCount, startDate, completionDate, locationsCount, countries[], studyUrl, source`.

`studyUrl` always points at `https://clinicaltrials.gov/study/{nctId}`.

## Who it's for
Biotech BD, CROs, patient-recruitment and medtech sales teams tracking recruiting trials.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new studys since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "nctId": "NCT06417177",
  "briefTitle": "Impact of Early Aging and Menopause on the Vascular Responses to Hypoxia",
  "status": "RECRUITING",
  "phases": [
    "EARLY_PHASE1"
  ],
  "leadSponsor": "University of Missouri-Columbia",
  "sponsorClass": "OTHER",
  "conditions": [
    "Aging",
    "Menopause",
    "Hypoxia",
    "Vasodilation"
  ],
  "interventions": [
    "Placebo",
    "Propranolol",
    "Gemtesa"
  ],
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `nctId` | string | "NCT06417177" |
| `briefTitle` | string | "Impact of Early Aging and Menopause on the Vascular Respons… |
| `status` | string | "RECRUITING" |
| `phases` | array | ["EARLY_PHASE1"] |
| `leadSponsor` | string | "University of Missouri-Columbia" |
| `sponsorClass` | string | "OTHER" |
| `conditions` | array | ["Aging", "Menopause", "Hypoxia", "Vasodilation"] |
| `interventions` | array | ["Placebo", "Propranolol", "Gemtesa"] |
| `enrollmentCount` | number | 75 |
| `startDate` | string | "2024-06-03" |
| `completionDate` | string | "2027-07" |
| `locationsCount` | number | 1 |
| `countries` | array | ["United States"] |
| `studyUrl` | string | "https://clinicaltrials.gov/study/NCT06417177" |
| `source` | string | "clinicaltrials.gov" |
| `scrapedAt` | string | When this run wrote the record (ISO 8601, UTC). |
| `actorVersion` | string | Actor version that produced the record. |

## Safety, privacy, and limits
- **Official public APIs only.** No logins, no paywalled pages, no HTML scraping. Requests follow each source's published access rules.
- **Polite by design.** Per-host rate limiting, per-request timeouts, and retries with exponential backoff that honor `Retry-After`.
- **Hard caps.** `maxResults` has a maximum, and `maxRunSeconds` (default 300) stops the run cleanly and keeps what was collected.
- **No personal data harvesting.** Email addresses and phone numbers in free text are replaced with `[email removed]` / `[phone removed]`.
- **Clean output.** Every record has a stable `recordId`; duplicates inside a run are dropped. A `RUN_STATS` record in the key-value store shows requests, retries, duplicates, and redactions.
- **Clear failures.** Bad input or a source outage ends the run with a plain-English status message instead of a silent empty dataset.

## FAQ
**Do I need an API key?** No. Every source used here is public.

**How do I get only new studys?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Honest limits
- Location lists can be long; the Actor stores a site count and the unique country list, not every site address.
- Enrollment is whatever the registry reports (often an estimate) and may be blank.
- ClinicalTrials.gov may rate-limit bursts. The Actor retries with backoff and honors `Retry-After`.
- This Actor reads ClinicalTrials.gov only. It does not scrape company pipelines, EU CTR, or WHO ICTRP.

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official ClinicalTrials.gov v2 API, recruiting-default filters, sponsor/country/phase support, hard timeouts.
