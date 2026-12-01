# HN Hiring & Show HN Lead Radar: Who is hiring jobs and new launches

**Structured leads from Hacker News** — the latest monthly **Ask HN: Who is hiring?** thread, plus new **Show HN** launches — from the **official HN Algolia API**. No API key, no login, no HTML scraping of news.ycombinator.com.

Empty input (`{}`) uses `mode=both` and returns a balanced mix of structured job posts and launches (default 50 leads) in a few seconds, so scheduled runs and Apify's daily auto-test stay green.

## Why this one
- **Official public API only.** `GET https://hn.algolia.com/api/v1/search_by_date` and `GET https://hn.algolia.com/api/v1/items/<id>` ([docs](https://hn.algolia.com/api)). No key.
- **Who is hiring, already parsed.** The Actor auto-discovers the latest monthly thread posted by `whoishiring` (and ignores “Who wants to be hired?”), then turns each top-level job comment into company, role/headline, remote flag, locations, apply link, public contact emails that already appear in the post, and HN URL.
- **Show HN launches, already structured.** Title, points, comment count, author, product URL, extracted domain, HN URL, and created date.
- **Filters:** `mode` (`who_is_hiring`, `show_hn`, or `both`), `keywords`, `remoteOnly`, `minPoints` (Show HN), optional `threadId`, `maxResults`.
- **Does not hang.** Every HTTP call uses `AbortController` (default 10s). The combined fetch has an outer timeout (default 12s). Show HN and the hiring thread are requested in parallel.

## Quick starts
**Default mix (latest hiring thread + recent Show HN):**
```json
{}
```
**Remote jobs mentioning Python or TypeScript:**
```json
{ "mode": "who_is_hiring", "remoteOnly": true, "keywords": ["python", "typescript"], "maxResults": 100 }
```
**Show HN launches with at least 20 points:**
```json
{ "mode": "show_hn", "minPoints": 20, "maxResults": 50 }
```

## How the filters combine
All filters are ANDed. Keywords match if ANY term appears in the company, role, title, locations, or text. `remoteOnly` applies only to hiring posts; Show HN launches are left alone. `minPoints` applies only to Show HN. In `both` mode the Actor splits `maxResults` so the dataset is not dominated by whichever feed is more active that day.

## Output (one dataset item per lead)
Shared fields: `type` (`who_is_hiring` or `show_hn`), `id`, `title`, `author`, `hnUrl`, `postedAt`, `source`.

Hiring jobs also include `company, role, headline, remote, workStyle, locations[], applyUrl, urls[], contactEmails[], threadId, threadTitle, threadUrl, text`.

Show HN launches also include `points, commentCount, productUrl, domain, createdAt, storyText`.

Contact emails are copied only when they already appear in the public post. The Actor does not invent or look up emails.

## Who it's for
Recruiters, founders, investors and job seekers watching HN "Who is hiring?" and Show HN launches.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new leads since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "type": "who_is_hiring",
  "id": "50338732",
  "company": "Simple Analytics",
  "role": "DevOps Engineer",
  "headline": "Simple Analytics | DevOps Engineer | REMOTE (worldwide, any timezone) | Full-time, 32h, 24h possible | €5,000/month (full-time) | https://www.simpleanalytics.com/jobs/devops",
  "remote": true,
  "workStyle": "remote",
  "locations": [
    "worldwide, any timezone"
  ],
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `type` | string | "who_is_hiring" |
| `id` | string | "50338732" |
| `company` | string | "Simple Analytics" |
| `role` | string | "DevOps Engineer" |
| `headline` | string | "Simple Analytics | DevOps Engineer | REMOTE (worldwide, any… |
| `remote` | boolean | true |
| `workStyle` | string | "remote" |
| `locations` | array | ["worldwide, any timezone"] |
| `applyUrl` | string | "https://www.simpleanalytics.com/jobs/devops" |
| `urls` | array | ["https://www.simpleanalytics.com/jobs/devops", "https://new… |
| `contactEmails` | array | [] |
| `author` | string | "AdriaanvRossum" |
| `postedAt` | string | "2026-11-02T16:01:43.000Z" |
| `hnUrl` | string | "https://news.ycombinator.com/item?id=50338732" |
| `threadId` | string | "50338728" |
| `threadTitle` | string | "Ask HN: Who is hiring? (November 2026)" |
| `threadUrl` | string | "https://news.ycombinator.com/item?id=50338728" |
| `text` | string | "Simple Analytics | DevOps Engineer | REMOTE (worldwide, any… |
| `points` | null | null |
| `commentCount` | number | 5 |
| `productUrl` | string | "https://www.simpleanalytics.com/jobs/devops" |
| `domain` | string | "simpleanalytics.com" |
| `title` | string | "Simple Analytics — DevOps Engineer" |
| `source` | string | "hn-algolia" |
| `scrapedAt` | string | When this run wrote the record (ISO 8601, UTC). |
| `actorVersion` | string | Actor version that produced the record. |

## Safety, privacy, and limits
- **Official public APIs only.** No logins, no paywalled pages, no HTML scraping. Requests follow each source's published access rules.
- **Polite by design.** Per-host rate limiting, per-request timeouts, and retries with exponential backoff that honor `Retry-After`.
- **Hard caps.** `maxResults` has a maximum, and `maxRunSeconds` (default 300) stops the run cleanly and keeps what was collected.
- **No personal data harvesting.** Email addresses and phone numbers in free text are replaced with `[email removed]` / `[phone removed]`.
- **Contact emails are off by default.** `contactEmails` stays empty and emails in text are replaced with `[email removed]` unless you turn on `includeContactEmails`. Only do that if you have a lawful basis, and never for spam.
- **Clean output.** Every record has a stable `recordId`; duplicates inside a run are dropped. A `RUN_STATS` record in the key-value store shows requests, retries, duplicates, and redactions.
- **Clear failures.** Bad input or a source outage ends the run with a plain-English status message instead of a silent empty dataset.

## FAQ
**Do I need an API key?** No. Every source used here is public.

**How do I get only new leads?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Pricing
This Actor is currently free to use apart from normal Apify platform usage. If pricing is added later, it will be announced here and in the changelog first.

## Honest limits
- Company, role, locations, and remote are **parsed from the usual `|`-separated first line** of a hiring comment. Unusual formats still get a headline, text, URLs, and emails, but the structured fields may be thinner.
- Hiring threads are large; only **top-level comments** are treated as job posts (replies are not).
- Public emails are whatever the poster chose to publish. They can be outdated.
- Public APIs can rate-limit bursts. The Actor retries with backoff and honors `Retry-After`.

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, contact emails opt-in only, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official HN Algolia API, auto-discovery of the latest Who is hiring thread, Show HN launches, structured fields, hard timeouts.
