# Package Release Radar: new versions on npm, PyPI, and Crates.io

**Track new and recently updated packages** from the official **npm registry**, **PyPI**, and **crates.io** public APIs. No API key, no login, no HTML scraping.

Empty input (`{}`) queries all three ecosystems and returns a balanced mix of recent releases (default 50) in a few seconds, so scheduled runs and Apify's daily auto-test stay green.

## Why this one
- **Official public APIs only.**
  - npm: `GET https://registry.npmjs.org/-/v1/search`
  - PyPI: `GET https://pypi.org/rss/updates.xml` (and `GET https://pypi.org/pypi/<pkg>/json` for a watchlist name)
  - crates.io: `GET https://crates.io/api/v1/crates?sort=recent-updates` (descriptive User-Agent, as required)
- **Filters:** `ecosystems` (npm, pypi, crates), `keyword`, optional `packages` watchlist, `maxResults`.
- **Clean structured output:** ecosystem, name, version, description, publishedAt, homepageUrl, packageUrl.
- **Does not hang.** Every HTTP call uses `AbortController` (default 12s). The combined fetch has an outer timeout (default 14s). Registries are requested in parallel.

## Quick starts
**Default mix (latest from all three registries):**
```json
{}
```
**npm only, matching "lint":**
```json
{ "ecosystems": ["npm"], "keyword": "lint", "maxResults": 50 }
```
**Watch a few names across ecosystems:**
```json
{ "packages": ["requests", "serde", "left-pad"], "maxResults": 20 }
```

## How the filters combine
All filters are ANDed. Keywords go to the official npm and crates.io search APIs, and are also applied to PyPI RSS titles and descriptions. In the default three-ecosystem mode the Actor splits `maxResults` so one registry cannot crowd out the others. Watchlist lookups, when provided, are included first.

## Output (one dataset item per package version)
`ecosystem, name, version, description, publishedAt, homepageUrl, repositoryUrl, packageUrl, license, watched, source`.

## Who it's for
Developers, DevSecOps and dependency-management teams tracking npm, PyPI and crates.io releases.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new package versions since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "ecosystem": "npm",
  "name": "upp-platform-core",
  "version": "1.1.32",
  "description": "工户升级",
  "publishedAt": "2026-11-26T09:00:20.693Z",
  "homepageUrl": "",
  "repositoryUrl": "",
  "packageUrl": "https://www.npmjs.com/package/upp-platform-core",
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `ecosystem` | string | "npm" |
| `name` | string | "upp-platform-core" |
| `version` | string | "1.1.32" |
| `description` | string | "工户升级" |
| `publishedAt` | string | "2026-11-26T09:00:20.693Z" |
| `homepageUrl` | string | "" |
| `repositoryUrl` | string | "" |
| `packageUrl` | string | "https://www.npmjs.com/package/upp-platform-core" |
| `license` | string | "MIT" |
| `watched` | boolean | false |
| `source` | string | "npm" |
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

**How do I get only new package versions?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Pricing
This Actor is currently free to use apart from normal Apify platform usage. If pricing is added later, it will be announced here and in the changelog first.

## Honest limits
- npm's search API requires a 2–64 character `text` query. When you leave Keyword empty, the Actor uses a `created:>` window and then sorts by the package's official publish date. That is a recent-and-active slice, not a complete firehose of every npm publish.
- PyPI's updates RSS is the official recent-updates feed (about 100 items) and does not accept a server-side search term.
- Watchlist names are looked up on each selected ecosystem; a name that only exists on one registry simply will not return hits on the others.
- Public APIs can rate-limit bursts. The Actor retries with backoff and honors `Retry-After`. crates.io requires a descriptive User-Agent; this Actor always sends one.

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official npm, PyPI, and crates.io APIs, watchlist lookups, hard timeouts.
