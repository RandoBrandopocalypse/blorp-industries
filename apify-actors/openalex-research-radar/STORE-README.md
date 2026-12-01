# OpenAlex Research Radar: academic works and grant funders

**Search scholarly works and grant-making funders** from the **official OpenAlex API**. No API key, no login, no HTML scraping.

Empty input (`{}`) returns the newest 50 works (default `entity=works`, `sortBy=publication_date:desc`) in a few seconds, so scheduled runs and Apify's daily auto-test stay green.

## Why this one
- **Official public API only.** `GET https://api.openalex.org/works` and `GET https://api.openalex.org/funders` ([docs](https://docs.openalex.org/)). No key. The Actor identifies itself with a descriptive User-Agent and `mailto` parameter for OpenAlex's polite pool.
- **Filters that matter for research and grant-intel:**
  - `entity`: `works` (default) or `funders`
  - `search`: official OpenAlex search
  - `fromYear`, `openAccessOnly`, `minCitations` (works)
  - `sortBy`: `publication_date:desc` or `cited_by_count:desc`
- **Clean structured output:** title or funder name, DOI / OpenAlex id, publication year, citation count, authors or country, open-access URL, funders, OpenAlex URL.
- **Does not hang.** Every HTTP call uses `AbortController` (default 12s). The whole fetch has an outer timeout (default 14s).

## Quick starts
**Default snapshot (newest 50 works):**
```json
{}
```
**Highly cited open-access works on climate, since 2020:**
```json
{ "search": "climate", "fromYear": 2020, "openAccessOnly": true, "minCitations": 50, "sortBy": "cited_by_count:desc" }
```
**Largest funders:**
```json
{ "entity": "funders", "sortBy": "cited_by_count:desc", "maxResults": 50 }
```

## How the filters combine
All filters are ANDed and, for works, sent to the official API (`filter=from_publication_date,is_oa,cited_by_count`). `openAccessOnly`, `fromYear`, and work-style date sort are ignored or remapped when `entity=funders`.

## Output (one dataset item per record)
Works: `entity, id, title, name, doi, doiUrl, publicationYear, publicationDate, citedByCount, type, authors[], countries[], isOpenAccess, openAccessUrl, funders[], funderIds[], grants[], language, openAlexUrl, source`.

Funders also include `country, worksCount, homepageUrl, ror, description`.

## Who it's for
Research offices, grant analysts and science journalists searching scholarly works and funders.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new records since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "entity": "works",
  "id": "W7212496298",
  "title": "BLOSSOM statistical analysis plan v1.1",
  "name": "BLOSSOM statistical analysis plan v1.1",
  "doi": "10.17632/3r47rvgdg7",
  "doiUrl": "https://doi.org/10.17632/3r47rvgdg7",
  "publicationYear": 2027,
  "publicationDate": "2027-11-26",
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `entity` | string | "works" |
| `id` | string | "W7212496298" |
| `title` | string | "BLOSSOM statistical analysis plan v1.1" |
| `name` | string | "BLOSSOM statistical analysis plan v1.1" |
| `doi` | string | "10.17632/3r47rvgdg7" |
| `doiUrl` | string | "https://doi.org/10.17632/3r47rvgdg7" |
| `publicationYear` | number | 2027 |
| `publicationDate` | string | "2027-11-26" |
| `citedByCount` | number | 0 |
| `type` | string | "dataset" |
| `authors` | array | ["Lindsay Wu"] |
| `countries` | array | [] |
| `isOpenAccess` | boolean | true |
| `openAccessUrl` | string | "https://doi.org/10.17632/3r47rvgdg7" |
| `funders` | array | [] |
| `funderIds` | array | [] |
| `grants` | array | [] |
| `language` | string | "en" |
| `openAlexUrl` | string | "https://openalex.org/W7212496298" |
| `source` | string | "openalex" |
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

**How do I get only new records?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Pricing
This Actor is currently free to use apart from normal Apify platform usage. If pricing is added later, it will be announced here and in the changelog first.

## Honest limits
- OpenAlex is a bibliographic index, not a publisher. Citation counts and open-access flags are OpenAlex's, and they change over time.
- Authorship lists can be truncated on very large author sets (`is_authors_truncated` in the upstream record). This Actor keeps the authors OpenAlex returns on the selected page.
- Unauthenticated traffic shares a daily polite-pool budget per IP. This Actor stays well under typical limits (one small page per run). If you need a dedicated budget, add an OpenAlex key later in your own environment.
- Public APIs can rate-limit bursts. The Actor retries with backoff and honors `Retry-After`.

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, configurable fair-use `contactEmail`, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official OpenAlex works and funders, year/OA/citation filters, hard timeouts.
