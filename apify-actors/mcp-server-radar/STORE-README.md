# MCP Server Radar: official MCP registry directory, with search, new-server alerts, and filters

**Get only the NEW MCP servers since your last run** — or a filtered snapshot — from the **official Model Context Protocol registry**. As of Nov 26, 2026 the registry lists **20,000+ latest servers** (active listings, `version=latest`). No API key, no login, no HTML scraping.

Every result is already structured: publisher, transports (streamable-http, SSE, stdio), remote URLs, package install hints, repository, website, status, and rule-based categories. Put it on a daily schedule and it becomes a new-server alert feed for Slack, Discord, any webhook (Zapier, Make, n8n), or email.

## Why this one
- **Official public API only.** `GET https://registry.modelcontextprotocol.io/v0/servers` ([docs](https://registry.modelcontextprotocol.io/docs), [OpenAPI](https://registry.modelcontextprotocol.io/openapi.yaml)). No marketplace HTML, no unofficial scrapers, no key.
- **Built for alerts, not just dumps.** `mode=new` remembers what a profile has already seen. After the first run it asks the official API for records `updated_since` the last run, so a daily job does not walk the whole catalog.
- **Filters that matter for agent builders and lead-gen:**
  - `search`: official name-substring query (3+ characters)
  - `categories`: Search/Web, Git/DevTools, Browser/Automation, Database/Data, Communication, Cloud/Infra, Payments/Commerce, Files/Storage, AI/LLM, Productivity, Security, Official/Reference
  - `transports`, `deployment` (remote / package / both)
  - `keywords`, `excludeKeywords`, `publishers`, `hasRepository`, `hasWebsite`
  - `updatedWithinDays`, `publishedWithinDays`, `includeUpdated` (new versions of servers you already track)
- **Does not hang.** Every HTTP call uses `AbortController` (default 15s). The whole official-registry crawl has an outer timeout (default 90s) so a stuck page cannot stall the run.
- **Deterministic and de-duplicated** by official server name. Newest `updatedAt` first, stable tie-break.

## Quick starts
The default run (`mode: "all"`, 100 results) is a snapshot. For alerts, set `"mode": "new"` and a `stateKey`; repeat alert runs return only what is new, which may be 0–5 items.

**Snapshot of official GitHub-related MCP servers:**
```json
{ "search": "github", "mode": "all", "maxResults": 100 }
```
**Daily alerts: new remote AI/LLM or DevTools servers, to Slack:**
```json
{
  "categories": ["AI/LLM", "Git/DevTools"],
  "deployment": "remote",
  "mode": "new",
  "firstRunBehavior": "baselineOnly",
  "stateKey": "remote-ai",
  "webhookUrl": "https://hooks.slack.com/services/…",
  "webhookFormat": "slack"
}
```
**Servers first published in the last 7 days:**
```json
{ "publishedWithinDays": 7, "mode": "all", "maxResults": 500 }
```

## How the filters combine
All filters are ANDed. `search` is applied by the official API (name substring). The other filters run on the structured records after fetch. Short keyword terms (3 letters or less) match whole words only. Deprecated and deleted servers are hidden unless you opt in.

## Output (one dataset item per server)
`name, title, description, version, publisher, categories[], status, publishedAt, updatedAt, websiteUrl, repositoryUrl, repositorySource, repositorySubfolder, registryUrl, isRemote, isPackage, transports[], remoteUrls[], packages[], installHint, firstSeenAt, isNew, isUpdated, source, serverKey`.

## Who it's for
AI agent builders, devtool teams, and analysts tracking the Model Context Protocol ecosystem.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "serverKey": "official-registry:ai.sidetrip.connect/github",
  "name": "ai.sidetrip.connect/github",
  "title": "Sidetrip GitHub",
  "description": "Read-only explorer for public GitHub repos, releases, issues. Demo by Sidetrip Connect. No key.",
  "version": "1.0.0",
  "publisher": "ai.sidetrip.connect",
  "status": "active",
  "isLatest": true,
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.2"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `serverKey` | string | "official-registry:ai.sidetrip.connect/github" |
| `name` | string | "ai.sidetrip.connect/github" |
| `title` | string | "Sidetrip GitHub" |
| `description` | string | "Read-only explorer for public GitHub repos, releases, issue… |
| `version` | string | "1.0.0" |
| `publisher` | string | "ai.sidetrip.connect" |
| `status` | string | "active" |
| `isLatest` | boolean | true |
| `publishedAt` | string | "2026-11-26T02:50:10.61199Z" |
| `updatedAt` | string | "2026-11-26T02:50:10.61199Z" |
| `statusChangedAt` | string | "2026-11-26T02:50:10.61199Z" |
| `websiteUrl` | string | "https://connect.sidetrip.ai/demos?utm_source=mcp-registry" |
| `repositoryUrl` | string | "" |
| `repositorySource` | string | "" |
| `repositorySubfolder` | string | "" |
| `registryUrl` | string | "https://registry.modelcontextprotocol.io/v0/servers/ai.side… |
| `isRemote` | boolean | true |
| `isPackage` | boolean | false |
| `transports` | array | ["streamable-http"] |
| `remoteUrls` | array | ["https://demo-github.sidetrip.ai/mcp"] |
| `packages` | array | [] |
| `installHint` | string | "streamable-http: https://demo-github.sidetrip.ai/mcp" |
| `icons` | array | [] |
| `source` | string | "official-registry" |
| `categories` | array | ["Git/DevTools"] |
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

**How do I get only new servers?** Use the built-in alert mode described above (`mode` / `stateKey`).

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Pricing
This Actor is currently free to use apart from normal Apify platform usage. If pricing is added later, it will be announced here and in the changelog first.

## Honest limits
- Categories come from **rules on the name, title, and description**, not from a human review or a model. Treat them as a first filter, not a guarantee.
- The official catalog is large (20,000+ latest servers, counted live on Nov 26, 2026; the count was capped at 200 pages so the true total is at least that). A full snapshot needs a higher `maxResults` and may need a higher `sourceTimeoutMs`.
- `search` is a name substring on the official API, not full-text search across descriptions. Use `keywords` for description matches.
- This Actor reads the official registry only. It does not scrape PulseMCP, mcp.so, Glama, or Smithery (Smithery's own API was shut down on Oct 31, 2026).
- Public APIs can rate-limit bursts. The Actor retries with backoff and honors `Retry-After`.

## Changelog
- **1.2 (Nov 30, 2026):** Default run fixed: `mode` now defaults to `"all"` (snapshot) instead of `"new"` (alerts), and `maxResults` defaults to 100. With the old defaults a repeat run from the Console returned only the few servers that were new since the previous run (for example 1), which looked broken and would fail Apify's daily default-input test. Alerts still work exactly as before: pick `mode: "new"` with a `stateKey`. The run status message now says how many servers were new vs. matching.
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, email/phone redaction, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official MCP Registry, alert memory, categories, transport/deployment filters, Slack/Discord/email, hard timeouts.
