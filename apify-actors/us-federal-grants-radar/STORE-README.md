# US Federal Grants Radar — open and forecasted opportunities from the official Grants.gov API

Search **currently posted** (and optionally forecasted, closed, or archived) U.S. federal grant opportunities from the **official Grants.gov Search API**. Filter by keyword, agency, status, and funding category. Every result is a clean structured record with the opportunity number, title, agency, open and close dates, funding category, and a **direct Grants.gov URL**. No API key, no login, no HTML scraping.

Put it on a schedule to watch new NIH, NSF, DOE, or USDA opportunities, or run a one-shot search for a topic like "cybersecurity" or "artificial intelligence."

## Why this one
- **Official public API only.** `POST https://api.grants.gov/v1/api/search2` ([Grants.gov API](https://www.grants.gov/search-grants)). Optional detail enrichment uses `POST https://api.grants.gov/v1/api/fetchOpportunity`. No marketplace HTML, no unofficial scrapers, no key.
- **Filters that matter for grant writers, universities, nonprofits, and contractors:**
  - `keyword`: official Grants.gov keyword search
  - `agency`: code or name (`NSF`, `HHS`, `HHS-NIH11`, `National Institutes of Health`). Parent departments are matched across their sub-agencies
  - `oppStatuses`: `posted` (default), `forecasted`, `closed`, `archived`
  - `fundingCategories`: official Grants.gov categories such as Health, Education, Energy, and Science and Technology
  - `maxResults`: default 50, cap 1,000
- **Does not hang.** Every HTTP call uses `AbortController` (default 10s). The whole search plus optional detail enrichment has an outer timeout (default 20s) so a stuck request cannot stall the run.
- **Newest open dates first** by default (`sortBy=openDate|desc`). Forecasted opportunities with no close date are kept, with `closeDate` left blank.

## Quick starts
**Latest open opportunities (the default — equivalent to `{}`):**
```json
{}
```
**Open NSF or NIH grants in science and technology:**
```json
{ "agency": "NSF", "fundingCategories": ["ST"], "maxResults": 50 }
```
**Open and forecasted opportunities mentioning cybersecurity:**
```json
{ "keyword": "cybersecurity", "oppStatuses": ["posted", "forecasted"], "maxResults": 100 }
```
**Health grants from HHS sub-agencies, including NIH:**
```json
{ "agency": "HHS", "fundingCategories": ["HL"], "oppStatuses": ["posted"] }
```

## How the filters combine
All filters are ANDed. `keyword`, `oppStatuses`, and `fundingCategories` are applied by the official Search API. `agency` is sent as an official agency code when it looks like one (for example `HHS-NIH11` or `NSF`); parent names and department codes such as `HHS` or `USDA` are matched on the returned `agency` / `agencyCode` fields so sub-agencies are not missed.

## Output (one dataset item per opportunity)
`opportunityId, opportunityNumber, title, agency, agencyCode, status, openDate, closeDate, fundingCategories[], fundingCategory, opportunityUrl, docType, cfdaList[], source`.

When detail enrichment is on (default), the Actor also fills `awardCeiling, awardFloor, costSharing, opportunityCategory, agencyContactEmail, fundingDescUrl, archiveDate, summary`.

`openDate` and `closeDate` are normalized to `YYYY-MM-DD`. `opportunityUrl` always points at `https://www.grants.gov/search-results-detail/{id}`.

## Who it's for
Grant writers, nonprofits, universities and small businesses hunting US federal funding.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new opportunitys since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "opportunityId": "364307",
  "opportunityNumber": "DOS-MANAMA-PD-2027-001",
  "title": "U.S. Mission to the Kingdom of Bahrain Annual Program Statement (Public Diplomacy Small Grants Program)",
  "agency": "U.S. Mission to Bahrain",
  "agencyCode": "DOS-BAH",
  "status": "posted",
  "openDate": "2026-11-25",
  "closeDate": "2027-08-15",
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `opportunityId` | string | "364307" |
| `opportunityNumber` | string | "DOS-MANAMA-PD-2027-001" |
| `title` | string | "U.S. Mission to the Kingdom of Bahrain Annual Program State… |
| `agency` | string | "U.S. Mission to Bahrain" |
| `agencyCode` | string | "DOS-BAH" |
| `status` | string | "posted" |
| `openDate` | string | "2026-11-25" |
| `closeDate` | string | "2027-08-15" |
| `fundingCategories` | array | ["O"] |
| `fundingCategory` | string | "Other (see text field entitled \"Explanation of Other Categ… |
| `opportunityUrl` | string | "https://www.grants.gov/search-results-detail/364307" |
| `docType` | string | "synopsis" |
| `cfdaList` | array | ["19.040", "19.022"] |
| `source` | string | "grants.gov" |
| `awardCeiling` | number | 80000 |
| `awardFloor` | number | 5000 |
| `costSharing` | boolean | false |
| `opportunityCategory` | string | "Discretionary" |
| `agencyContactEmail` | string | "[email]" |
| `fundingDescUrl` | string | "" |
| `archiveDate` | string | "2027-09-14" |
| `summary` | string | "The Public Affairs Section (PAS) of the U.S. Embassy in Man… |
| `scrapedAt` | string | When this run wrote the record (ISO 8601, UTC). |
| `actorVersion` | string | Actor version that produced the record. |

## Safety, privacy, and limits
- **Official public APIs only.** No logins, no paywalled pages, no HTML scraping. Requests follow each source's published access rules.
- **Polite by design.** Per-host rate limiting, per-request timeouts, and retries with exponential backoff that honor `Retry-After`.
- **Hard caps.** `maxResults` has a maximum, and `maxRunSeconds` (default 300) stops the run cleanly and keeps what was collected.
- **No personal data harvesting.** Email addresses and phone numbers in free text are replaced with `[email removed]` / `[phone removed]`.
- **Contact emails are off by default.** `agencyContactEmail` stays empty and emails in text are replaced with `[email removed]` unless you turn on `includeContactEmails`. Only do that if you have a lawful basis, and never for spam.
- **Clean output.** Every record has a stable `recordId`; duplicates inside a run are dropped. A `RUN_STATS` record in the key-value store shows requests, retries, duplicates, and redactions.
- **Clear failures.** Bad input or a source outage ends the run with a plain-English status message instead of a silent empty dataset.

## FAQ
**Do I need an API key?** No. Every source used here is public.

**How do I get only new opportunitys?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Honest limits
- Funding category, award floor/ceiling, and the short summary come from the official `fetchOpportunity` call. If that enrichment request fails, the search record is still returned and `fundingCategory` may be blank.
- Award ceiling is often listed as "none" on NIH parent announcements; the Actor stores that as `null`, not zero.
- Grants.gov may rate-limit bursts. The Actor retries with backoff and honors `Retry-After`.
- This Actor reads Grants.gov only. It does not search foundation directories, SAM.gov contract opportunities, or USAspending award history.

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, contact emails opt-in only, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official Grants.gov Search API, agency and funding-category filters, optional detail enrichment, hard timeouts.
