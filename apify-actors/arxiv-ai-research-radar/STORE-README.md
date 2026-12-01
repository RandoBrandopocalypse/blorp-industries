# arXiv AI Research Radar — cs.AI, cs.LG, and cs.CL papers

Search **new and updated AI and machine learning papers** from the **official arXiv Atom API**. Filter by category (default `cs.AI`, `cs.LG`, `cs.CL`), keyword, and sort. Every result is a clean structured record with the arXiv ID, title, authors, primary category, categories, published and updated dates, summary, and **direct PDF and abstract URLs**. No API key, no login, no HTML scraping.

Put it on a schedule to watch new submissions in your categories, or run a one-shot keyword search.

## Why this one
- **Official public API only.** `GET https://export.arxiv.org/api/query`. No site HTML, no unofficial scrapers, no key.
- **Filters that matter for AI labs, analyst teams, and academic-competitor trackers:**
  - `categories`: official arXiv codes, default `cs.AI`, `cs.LG`, `cs.CL` (also cs.CV, stat.ML, and others)
  - `keyword`: official `all:keyword` ANDed with the category clause
  - `sortBy`: `submittedDate` (default), `lastUpdatedDate`, or `relevance`
  - `maxResults`: default 50, cap 1,000
- **Does not hang.** Every HTTP call uses `AbortController` (default 10s). The whole search has an outer timeout (default 20s).
- **Newest submissions first** by default (`sortBy=submittedDate`, `sortOrder=descending`).

## Quick starts
**Latest cs.AI, cs.LG, and cs.CL papers (the default — equivalent to `{}`):**
```json
{}
```
**Newest computer-vision papers:**
```json
{ "categories": ["cs.CV"], "sortBy": "submittedDate", "maxResults": 50 }
```
**Papers about transformers in the default AI categories:**
```json
{ "keyword": "transformer", "maxResults": 100 }
```
**Recently updated speech papers:**
```json
{ "categories": ["eess.AS", "cs.CL"], "sortBy": "lastUpdatedDate" }
```

## How the filters combine
Categories are OR'd (`cat:cs.AI OR cat:cs.LG OR cat:cs.CL`). A keyword is ANDed (`all:transformer AND (cat:cs.AI OR …)`). Multi-word keywords are quoted. Aliases such as `AI` or `ml` map to `cs.AI` and `stat.ML`.

## Output (one dataset item per paper)
`arxivId, version, title, authors[], primaryCategory, categories[], published, updated, summary, pdfUrl, absUrl, source`.

`pdfUrl` points at `https://arxiv.org/pdf/{arxivId}` and `absUrl` at `https://arxiv.org/abs/{arxivId}` when a feed link is missing. Titles and summaries have XML entities decoded and whitespace collapsed.

## Who it's for
Researchers, AI newsletter writers and R&D teams tracking new arXiv papers.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new papers since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "arxivId": "2611.34942",
  "version": "v1",
  "title": "Spectrum Adaptation of AI-Native Autoencoder Communications with Transfer Learning",
  "authors": [
    "Yalin E. Sagduyu",
    "Tugba Erpek"
  ],
  "primaryCategory": "cs.NI",
  "categories": [
    "cs.NI",
    "cs.AI",
    "eess.SP"
  ],
  "published": "2026-11-25T18:59:57Z",
  "updated": "2026-11-25T18:59:57Z",
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `arxivId` | string | "2611.34942" |
| `version` | string | "v1" |
| `title` | string | "Spectrum Adaptation of AI-Native Autoencoder Communications… |
| `authors` | array | ["Yalin E. Sagduyu", "Tugba Erpek"] |
| `primaryCategory` | string | "cs.NI" |
| `categories` | array | ["cs.NI", "cs.AI", "eess.SP"] |
| `published` | string | "2026-11-25T18:59:57Z" |
| `updated` | string | "2026-11-25T18:59:57Z" |
| `summary` | string | "End-to-end physical-layer learning replaces separate modula… |
| `pdfUrl` | string | "https://arxiv.org/pdf/2611.34942v1" |
| `absUrl` | string | "https://arxiv.org/abs/2611.34942v1" |
| `source` | string | "arxiv" |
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

**How do I get only new papers?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Honest limits
- A paper can be cross-listed: the primary category may be outside your filter (for example a `cs.NI` paper also tagged `cs.AI`). That is how arXiv search works.
- The official API can be slow if you request very large pages. The Actor pages in chunks of 100 with hard timeouts.
- This Actor reads the arXiv Atom API only. It does not fetch PDF text, citations, or OpenAlex metadata.

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official arXiv Atom API, AI/ML category defaults, hard timeouts.
