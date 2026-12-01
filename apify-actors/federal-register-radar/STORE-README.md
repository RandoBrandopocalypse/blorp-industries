# Federal Register Radar: daily rules, proposed rules, and notices

**Track new U.S. Federal Register documents** — rules, proposed rules, notices, and presidential documents — from the **official Federal Register API**. No API key, no login, no HTML scraping.

Empty input (`{}`) returns the newest 50 documents from the last 7 days in a few seconds, so scheduled runs and Apify's daily auto-test stay green.

## Why this one
- **Official public API only.** `GET https://www.federalregister.gov/api/v1/documents.json` ([docs](https://www.federalregister.gov/developers/documentation/api/v1)). No key.
- **Filters that matter for counsel, compliance, and policy teams:**
  - `keyword`: official term search
  - `documentTypes`: `RULE`, `PRORULE`, `NOTICE`, `PRESDOCU`
  - `agency`: official slug (`environmental-protection-agency`) or a name / abbreviation (`EPA`)
  - `daysBack`: default 7 (set `0` for no lower date bound)
  - `significantOnly`: documents the Federal Register marks as significant
- **Clean structured output:** document number, title, type, agencies, publication date, abstract, significant flag, citation, official HTML and PDF URLs.
- **Does not hang.** Every HTTP call uses `AbortController` (default 12s). The whole fetch has an outer timeout (default 14s).

## Quick starts
**Default snapshot (newest 50 documents, last 7 days):**
```json
{}
```
**Significant EPA rulemakings in the last 30 days:**
```json
{ "agency": "EPA", "significantOnly": true, "daysBack": 30, "maxResults": 100 }
```
**Proposed rules mentioning artificial intelligence:**
```json
{ "keyword": "artificial intelligence", "documentTypes": ["PRORULE"], "daysBack": 90 }
```

## How the filters combine
All filters are ANDed. Keyword, document type, significant-only, and the lookback window are sent to the official API. Agency slugs are also sent to the official API; name and abbreviation matches (for example `EPA`) are applied on the structured records after fetch.

## Output (one dataset item per document)
`documentNumber, title, type, typeCode, agencies[], agencySlugs[], publicationDate, abstract, significant, pdfUrl, htmlUrl, citation, action, subtype, source`.

## Who it's for
Compliance, policy, legal and government-affairs teams tracking new US rules and notices.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new documents since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "documentNumber": "2026-24236",
  "title": "Expeditious Enforcement of Capital Sentences and the Pursuit of Justice for Victims of Heinous Crimes",
  "type": "Presidential Document",
  "typeCode": "PRESDOCU",
  "agencies": [
    "Executive Office of the President"
  ],
  "agencySlugs": [
    "executive-office-of-the-president"
  ],
  "publicationDate": "2026-11-27",
  "abstract": "",
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `documentNumber` | string | "2026-24236" |
| `title` | string | "Expeditious Enforcement of Capital Sentences and the Pursui… |
| `type` | string | "Presidential Document" |
| `typeCode` | string | "PRESDOCU" |
| `agencies` | array | ["Executive Office of the President"] |
| `agencySlugs` | array | ["executive-office-of-the-president"] |
| `publicationDate` | string | "2026-11-27" |
| `abstract` | string | "" |
| `significant` | boolean | false |
| `pdfUrl` | string | "https://www.govinfo.gov/content/pkg/FR-2026-11-27/pdf/2026-… |
| `htmlUrl` | string | "https://www.federalregister.gov/documents/2026/11/27/2026-2… |
| `citation` | string | "91 FR 76953" |
| `action` | string | "" |
| `subtype` | string | "Memorandum" |
| `source` | string | "federal-register" |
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

**How do I get only new documents?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Pricing
This Actor is currently free to use apart from normal Apify platform usage. If pricing is added later, it will be announced here and in the changelog first.

## Honest limits
- `significant` is the Federal Register's own flag, not an independent legal determination.
- Abstracts are sometimes empty, especially for presidential documents and short notices. The title, citation, and links are still present.
- Public APIs can rate-limit bursts. The Actor retries with backoff and honors `Retry-After`.

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official Federal Register API, type/agency/keyword/significant filters, hard timeouts.
