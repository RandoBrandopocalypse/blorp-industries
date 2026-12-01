# AI Jobs Radar: new jobs from 390+ AI company boards, with remote-US, role, and salary filters

**Get only the NEW openings since your last run** from 393 verified career boards: xAI, Anthropic, OpenAI, Scale AI, Databricks, Perplexity, Cohere, Mistral, Hugging Face, ElevenLabs, Waymo, Figure, Anduril, Handshake, Snorkel and hundreds more AI labs, AI-infrastructure, robotics and AI-tooling companies. Or point it at **any company that hires through Greenhouse, Lever, or Ashby**.

Every result comes back **already labeled**: role category, remote-US eligibility, and an annual USD salary range parsed from the posting. Put it on a daily schedule and it becomes a job-alert feed for Slack, Discord, any webhook (Zapier, Make, n8n), or email.

## Why this one
- **393 boards built in, each checked live.** Every board returned HTTP 200, valid JSON, and at least one open job on Nov 26, 2026 (about 38,000 open roles). You don't have to find company slugs yourself.
- **Filters other job Actors don't have:**
  - `remoteUS`: remote jobs a US-based person can take (US, a US state, North America, or worldwide). It drops "Remote – Canada/UK/EMEA/India" listings.
  - `roleCategories`: AI/ML, Safety/Eval, Agent/Prompt Ops, Deployment/Solutions, Data/Training Ops, Engineering, Operations.
  - `minSalaryUsd`: uses the posted pay range. Hourly pay is annualized at 2,080 hours.
  - `postedWithinDays`, `keywords`, `locationContains`, `excludeKeywords`, `departments`, `employmentTypes`.
- **Official public APIs only** (Greenhouse, Lever, Ashby job-board APIs). No login, no proxies, no browser, no HTML scraping.
- **Deterministic and de-duplicated.** It removes the same job seen twice (same id, same link, or the same company + title + location). Output is newest first with a stable order.
- **Alert memory.** Each alert profile (`stateKey`) remembers what it has shown you. If a board is down, its memory is kept, so the next run doesn't flood you with "new" jobs.

## Quick starts
The default run (`mode: "all"`, 100 results) is a snapshot. For alerts, set `"mode": "new"` and a `stateKey`; repeat alert runs return only what is new, which may be 0–5 items.

**Remote-US AI safety & eval jobs paying $150k+:**
```json
{ "roleCategories": ["Safety/Eval", "AI/ML"], "remoteUS": true, "minSalaryUsd": 150000, "mode": "all" }
```
**Daily alerts: remote-US or New York, AI-adjacent ops roles, to Slack:**
```json
{ "remoteUS": true, "locationContains": ["New York", "NY"],
  "roleCategories": ["Data/Training Ops", "Deployment/Solutions", "Operations", "Agent/Prompt Ops"],
  "mode": "new", "firstRunBehavior": "baselineOnly", "stateKey": "ny-ops",
  "webhookUrl": "https://hooks.slack.com/services/…", "webhookFormat": "slack" }
```
**Your own company list:** `{ "companies": ["greenhouse:xai|xAI", "ashby:openai|OpenAI", "notion"] }`. A bare slug auto-detects the ATS.

## How the filters combine
- All filters are ANDed together, with one exception: when both `remoteUS` and `locationContains` are set, a job passes if it is remote-US **or** matches the location.
- `minSalaryUsd` keeps a job if the **top** of its posted range is at least the minimum. Jobs with no posted pay are dropped unless `includeJobsWithoutSalary` is true.
- Short terms (3 letters or less, like `ml` or `TX`) match whole words only.

## Output (one dataset item per job)
`company, title, roleCategories[], location, allLocations[], isRemote, isRemoteUS, workplaceType, employmentType, compensation, salaryMinUsd, salaryMaxUsd, salaryPeriod, salaryText, department, team, url, applyUrl, publishedAt, updatedAt, firstSeenAt, isNew, source, boardSlug, jobId, jobKey` (+ `description` if `includeDescription` is on).

## Who it's for
Job seekers, recruiters, and career coaches tracking AI and tech openings; HR-tech and job-alert builders.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "company": "Abridge",
  "title": "Revenue Operations Manager, AI Tools",
  "department": "Commercial",
  "team": "RevOps",
  "location": "United States - Remote",
  "allLocations": [
    "United States - Remote",
    "CHI Office",
    "SF Office",
    "NYC Office",
    "PGH Office"
  ],
  "isRemote": true,
  "workplaceType": "Hybrid",
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "2.2"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `company` | string | "Abridge" |
| `title` | string | "Revenue Operations Manager, AI Tools" |
| `department` | string | "Commercial" |
| `team` | string | "RevOps" |
| `location` | string | "United States - Remote" |
| `allLocations` | array | ["United States - Remote", "CHI Office", "SF Office", "NYC O… |
| `isRemote` | boolean | true |
| `workplaceType` | string | "Hybrid" |
| `employmentType` | string | "FullTime" |
| `compensation` | string | "$143,650 - $194,040" |
| `salaryMinUsd` | number | 143650 |
| `salaryMaxUsd` | number | 194040 |
| `salaryPeriod` | string | "year" |
| `salaryText` | string | "$143,650 - $194,040" |
| `roleCategories` | array | ["AI/ML", "Operations"] |
| `isRemoteUS` | boolean | true |
| `url` | string | "https://jobs.ashbyhq.com/Abridge/1bff8d14-d779-4e7b-9e11-01… |
| `applyUrl` | string | "https://jobs.ashbyhq.com/Abridge/1bff8d14-d779-4e7b-9e11-01… |
| `publishedAt` | string | "2026-11-25T02:57:16.722+00:00" |
| `updatedAt` | null | null |
| `firstSeenAt` | string | "2026-11-26T06:37:22.518Z" |
| `isNew` | boolean | true |
| `source` | string | "ashby" |
| `boardSlug` | string | "abridge" |
| `jobId` | string | "1bff8d14-d779-4e7b-9e11-01a57e0979c4" |
| `jobKey` | string | "ashby:abridge:1bff8d14-d779-4e7b-9e11-01a57e0979c4" |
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

**How do I get only new jobs?** Use the built-in alert mode described above (`mode` / `stateKey`).

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Pricing
This Actor is currently free to use apart from normal Apify platform usage. If pricing is added later, it will be announced here and in the changelog first.

## Honest limits
- Role categories and remote-US come from **rules on the title and location text**, not from reading the whole posting. On a random sample of 60 live jobs, hand-checked, the role labels matched exactly 87% of the time (Nov 26, 2026). Treat the labels as a strong first filter, not a guarantee.
- Salary is only as good as what the employer posts. About 1 in 4 jobs list pay. A bare `$200 - $240` with no unit is read as $200K–$240K a year.
- The built-in list is AI and tech companies. Use `excludeCompanies` to skip any employers you don't want to see.
- Public APIs can rate-limit bursts. The Actor retries with backoff and honors `Retry-After`.

## Changelog
- **2.2 (Nov 30, 2026):** Default run fixed: `mode` now defaults to `"all"` (snapshot) instead of `"new"` (alerts), and `maxResults` defaults to 100. With the old defaults a repeat run from the Console returned only the few jobs that were new since the previous run (for example 1), which looked broken and would fail Apify's daily default-input test. Alerts still work exactly as before: pick `mode: "new"` with a `stateKey`. The run status message now says how many jobs were new vs. matching. Fetching now stops starting new boards at ~70% of `maxRunSeconds`, so every run finishes with data inside the cap; if the hard cap still fires mid-fetch, the best matches collected so far are written before exit (alert state is not advanced).
- **2.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, email/phone redaction, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **2.0 (Nov 26, 2026):**
  - Board list grew from 28 to 393 verified boards.
  - New filters: `remoteUS`, `roleCategories`, `minSalaryUsd` and `locationContains`, plus the new output fields.
  - Deterministic de-duplication and stronger 429 handling.
  - Price lowered to $0.002 per job and $0.00005 per start.
- 1.0 (Nov 22, 2026): AI Lab Job Alerts, 28 boards.
