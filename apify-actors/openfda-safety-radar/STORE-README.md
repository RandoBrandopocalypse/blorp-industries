# openFDA Safety Radar — food, drug, and device recalls and enforcement

Search **FDA recall and enforcement records** from the **official openFDA API** for food, drugs, and devices. Filter by category, keyword, classification, state, and status. Every result is a clean structured record with the recall number, category, classification, status, recalling firm, product, reason, distribution pattern, city, state, and dates. No API key, no login, no HTML scraping.

Put it on a schedule to watch new Class I recalls, or run a one-shot search for a firm, ingredient, or state.

## Why this one
- **Official public API only.** `GET https://api.fda.gov/food/enforcement.json`, `.../drug/enforcement.json`, and `.../device/enforcement.json`. No site HTML, no unofficial scrapers, no key.
- **Filters that matter for brand-safety, retail compliance, insurance, and pharma-watch teams:**
  - `category`: `food`, `drug`, `device`, or `all` (default — all three endpoints, merged)
  - `keyword`: official openFDA full-text search (product, reason, firm, and other fields)
  - `classification`: Class I, Class II, or Class III
  - `state`: USPS code or name (`CA` or California)
  - `status`: e.g. Ongoing, Terminated, Completed
  - `maxResults`: default 50, cap 1,000
- **Does not hang.** Every HTTP call uses `AbortController` (default 10s). The whole search has an outer timeout (default 20s).
- **Newest report dates first.** When `category` is `all`, the three endpoint results are merged, de-duplicated by recall number, and capped after the merge.

## Quick starts
**Latest food, drug, and device enforcement records (the default — equivalent to `{}`):**
```json
{}
```
**Ongoing Class I recalls in any category:**
```json
{ "classification": "Class I", "status": "Ongoing", "maxResults": 50 }
```
**Food recalls mentioning Listeria:**
```json
{ "category": "food", "keyword": "listeria" }
```
**Drug recalls from firms in California:**
```json
{ "category": "drug", "state": "CA" }
```

## How the filters combine
All filters are ANDed in the official openFDA search syntax. `state` accepts a two-letter code or a full state name. `classification` accepts `Class I`, `I`, or `1`. Leave `status` empty to include terminated and completed records as well as ongoing ones.

## Output (one dataset item per recall)
`recallNumber, category, classification, status, recallingFirm, productDescription, reasonForRecall, distributionPattern, city, state, country, reportDate, recallInitiationDate, eventId, productType, productQuantity, voluntaryMandated, source`.

`reportDate` and `recallInitiationDate` are normalized to `YYYY-MM-DD`.

## Who it's for
QA/regulatory teams, supply-chain risk analysts and journalists tracking FDA recalls.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new recalls since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "recallNumber": "Z-0445-2027",
  "category": "device",
  "classification": "Class II",
  "status": "Ongoing",
  "recallingFirm": "IMRIS Imaging Inc",
  "productDescription": "IMRIS Operating Suite InVision 1.5T Operating Suite, Model Number: 12111-000, IMRIS  Product Description ORT400 Table, IMRIS Part Number 119900-000; medical scanner",
  "reasonForRecall": "Operating suite contains TruSystem Surgical Tables which are being recalled by Baxter.",
  "distributionPattern": "Distribution to US and China",
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `recallNumber` | string | "Z-0445-2027" |
| `category` | string | "device" |
| `classification` | string | "Class II" |
| `status` | string | "Ongoing" |
| `recallingFirm` | string | "IMRIS Imaging Inc" |
| `productDescription` | string | "IMRIS Operating Suite InVision 1.5T Operating Suite, Model … |
| `reasonForRecall` | string | "Operating suite contains TruSystem Surgical Tables which ar… |
| `distributionPattern` | string | "Distribution to US and China" |
| `city` | string | "Chaska" |
| `state` | string | "MN" |
| `country` | string | "United States" |
| `reportDate` | string | "2026-11-18" |
| `recallInitiationDate` | string | "2026-10-16" |
| `eventId` | string | "100216" |
| `productType` | string | "Devices" |
| `productQuantity` | string | "3 units" |
| `voluntaryMandated` | string | "Voluntary: Firm initiated" |
| `source` | string | "openfda" |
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

**How do I get only new recalls?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Honest limits
- openFDA is a public index of enforcement reports and can lag the agency's own postings. Treat it as the official public feed, not a guaranteed real-time alert firehose.
- Not every record has a state (foreign firms, for example). Empty `state` values are left blank, not guessed.
- A search that matches zero records is returned as an empty dataset, not an error (openFDA itself uses HTTP 404 for no hits; the Actor treats that as empty).
- Public openFDA rate limits apply. The Actor retries with backoff and honors `Retry-After`.
- This Actor reads openFDA enforcement endpoints only. It does not cover warning letters, Drugs@FDA approvals, or event-level FAERS case narratives as a separate feed.

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official openFDA food/drug/device enforcement APIs, merged "all" category, hard timeouts.
