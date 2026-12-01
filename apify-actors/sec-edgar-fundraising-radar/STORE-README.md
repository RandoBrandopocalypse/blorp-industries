# SEC EDGAR Fundraising Radar: Form D offerings and 8-K filings

**Structured leads from official SEC EDGAR recent filings** — new **Form D** (and D/A) private offerings and **8-K** current reports — from the official public Atom feeds. No API key, no login, no HTML scraping of EDGAR search pages.

Empty input (`{}`) uses `mode=both` and returns a balanced mix of Form D and 8-K filings (default 50) in a few seconds, so scheduled runs and Apify's daily auto-test stay green.

## Why this one
- **Official public feeds only.** `GET https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=D&output=atom` and the same endpoint with `type=8-K` ([EDGAR current filings](https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent), [fair access policy](https://www.sec.gov/os/accessing-edgar-data)). No key.
- **Already parsed.** Company name, 10-digit CIK, form type, filing date, accession number, official filing URL, company search URL, and 8-K item summary (for example Item 8.01 Other Events).
- **Filters:** `mode` (`form_d`, `8k`, or `both`), `keyword`, `maxResults`.
- **Does not hang.** Every HTTP call uses `AbortController` (default 12s). The combined fetch has an outer timeout (default 14s). Form D and 8-K are requested in parallel.

## Quick starts
**Default mix (recent Form D + 8-K):**
```json
{}
```
**Form D offerings only:**
```json
{ "mode": "form_d", "maxResults": 40 }
```
**8-K filings mentioning a company or item:**
```json
{ "mode": "8k", "keyword": "Item 1.01", "maxResults": 40 }
```

## How the filters combine
All filters are ANDed. In `both` mode the Actor splits `maxResults` so the dataset is not dominated by whichever form is more active that day. Keywords match company name, CIK, form type, accession number, or item summary.

## Output (one dataset item per filing)
`type` (`form_d` or `8k`), `companyName, cik, formType, filerRole, filedAt, updatedAt, accessionNumber, filingUrl, companyUrl, summary, items[], itemCodes[], title, source`.

## Who it's for
Investors, VC scouts, B2B sales and fintech analysts tracking companies raising money (Form D and more).

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new filings since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "type": "form_d",
  "companyName": "ValueAct Japan International II, L.P.",
  "cik": "0001951587",
  "formType": "D/A",
  "filerRole": "Filer",
  "filedAt": "2026-11-25",
  "updatedAt": "2026-11-25T17:29:36-05:00",
  "accessionNumber": "0001951587-26-000001",
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `type` | string | "form_d" |
| `companyName` | string | "ValueAct Japan International II, L.P." |
| `cik` | string | "0001951587" |
| `formType` | string | "D/A" |
| `filerRole` | string | "Filer" |
| `filedAt` | string | "2026-11-25" |
| `updatedAt` | string | "2026-11-25T17:29:36-05:00" |
| `accessionNumber` | string | "0001951587-26-000001" |
| `filingUrl` | string | "https://www.sec.gov/Archives/edgar/data/1951587/00019515872… |
| `companyUrl` | string | "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&… |
| `summary` | string | "Filed: 2026-11-25 AccNo: 0001951587-26-000001 Size: 9 KB\n\… |
| `items` | array | ["Item 3C: Investment Company Act Section 3(c)", "Item 3C.7:… |
| `itemCodes` | array | ["3C", "3C.7"] |
| `title` | string | "D/A - ValueAct Japan International II, L.P. (0001951587) (F… |
| `source` | string | "sec-edgar" |
| `scrapedAt` | string | When this run wrote the record (ISO 8601, UTC). |
| `actorVersion` | string | Actor version that produced the record. |

## Safety, privacy, and limits
- **Official public APIs only.** No logins, no paywalled pages, no HTML scraping. Requests follow each source's published access rules.
- **Polite by design.** Per-host rate limiting, per-request timeouts, and retries with exponential backoff that honor `Retry-After`.
- **Hard caps.** `maxResults` has a maximum, and `maxRunSeconds` (default 300) stops the run cleanly and keeps what was collected.
- **No personal data harvesting.** Email addresses and phone numbers in free text are replaced with `[email removed]` / `[phone removed]`.
- **Fair-use contact.** The source asks clients to identify themselves. Set `contactEmail` to your own address; it goes only into the request header to the official API and is never written to the output.
- **Clean output.** Every record has a stable `recordId`; duplicates inside a run are dropped. A `RUN_STATS` record in the key-value store shows requests, retries, duplicates, and redactions.
- **Clear failures.** Bad input or a source outage ends the run with a plain-English status message instead of a silent empty dataset.

## FAQ
**Do I need an API key?** No. Every source used here is public.

**How do I get only new filings?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Pricing
This Actor is currently free to use apart from normal Apify platform usage. If pricing is added later, it will be announced here and in the changelog first.

## Honest limits
- EDGAR's `type=D` parameter is a prefix match, so the official feed also includes forms like DEFA14A. This Actor **keeps only Form D and D/A** (and only 8-K / 8-K/A from the 8-K feed).
- These are **recent filings feeds**, not a full historical EDGAR search. For a company-specific history, open the `companyUrl` on SEC.gov.
- Form D tells you a private offering was filed; it is not a complete cap table or a verified raise amount. Amendment filings use form type `D/A`.
- 8-K item text comes from the official feed summary, which lists item codes and short labels, not the full exhibit.
- The SEC requires a descriptive User-Agent. This Actor sends one on every request and retries on `429` / `5xx`.
- Public APIs can rate-limit bursts. Keep schedules conservative (for example a few times a day, not once a second).

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, configurable fair-use `contactEmail`, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official EDGAR Atom current-filings feeds, Form D + 8-K, structured fields, hard timeouts.
