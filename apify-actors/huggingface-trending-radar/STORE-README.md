# Hugging Face Trending Radar — models, datasets, and Spaces

Search **trending and popular models, datasets, and Spaces** from the **official Hugging Face Hub API**. Filter by resource type, search, pipeline tag, and sort. Every result is a clean structured record with the id, author, resource type, pipeline tag, likes, downloads, trending score, license, tags, last modified time, and a **direct Hub URL**. No API key, no login, no HTML scraping.

Put it on a schedule to watch new trending models, or run a one-shot search for a pipeline tag like `text-generation`.

## Why this one
- **Official public API only.** `GET https://huggingface.co/api/models`, `.../datasets`, and `.../spaces`. No Hub HTML, no unofficial scrapers, no key.
- **Filters that matter for AI product, research, and developer-relations teams:**
  - `resourceType`: `models` (default), `datasets`, `spaces`, or `all`
  - `search`: official Hub search (e.g. llama, whisper)
  - `pipelineTag`: official `pipeline_tag` (e.g. text-generation, text-to-image)
  - `sortBy`: `trending` (default), `downloads`, `likes`, or `lastModified`
  - `maxResults`: default 50, cap 1,000
- **Does not hang.** Every HTTP call uses `AbortController` (default 10s). The whole search has an outer timeout (default 20s).
- When `resourceType` is `all`, the three endpoints are fetched in parallel, de-duplicated, and merged by the selected sort.

## Quick starts
**Currently trending models (the default — equivalent to `{}`):**
```json
{}
```
**Most-downloaded text-generation models:**
```json
{ "resourceType": "models", "pipelineTag": "text-generation", "sortBy": "downloads", "maxResults": 50 }
```
**Trending datasets and Spaces together:**
```json
{ "resourceType": "all", "sortBy": "trending", "maxResults": 50 }
```
**Search for Whisper-related models:**
```json
{ "search": "whisper", "sortBy": "likes" }
```

## Output (one dataset item per Hub item)
`id, author, resourceType, pipelineTag, likes, downloads, trendingScore, license, tags[], lastModified, createdAt, libraryName, url, source`.

`url` points at `https://huggingface.co/{id}` for models, `/datasets/{id}` for datasets, and `/spaces/{id}` for Spaces. License is taken from the official `license:` tag when present. Spaces often have no `downloads` value; that field is left `null` rather than guessed.

## Who it's for
ML engineers, AI investors and content creators tracking trending models, datasets and Spaces.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new Hub items since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "id": "thinkingmachines/Inkling-2-Mini",
  "author": "thinkingmachines",
  "resourceType": "models",
  "pipelineTag": "image-text-to-text",
  "likes": 6184,
  "downloads": 96527,
  "trendingScore": 1385.5,
  "license": "apache-2.0",
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `id` | string | "thinkingmachines/Inkling-2-Mini" |
| `author` | string | "thinkingmachines" |
| `resourceType` | string | "models" |
| `pipelineTag` | string | "image-text-to-text" |
| `likes` | number | 6184 |
| `downloads` | number | 96527 |
| `trendingScore` | number | 1385.5 |
| `license` | string | "apache-2.0" |
| `tags` | array | ["transformers", "safetensors", "inkling2_loop", "image-text… |
| `lastModified` | string | "2026-11-17T00:26:57.000Z" |
| `createdAt` | string | "2026-11-17T00:26:57.000Z" |
| `libraryName` | string | "transformers" |
| `url` | string | "https://huggingface.co/thinkingmachines/Inkling-2-Mini" |
| `source` | string | "huggingface" |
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

**How do I get only new Hub items?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Honest limits
- `pipelineTag` is a first-class Hub filter for models; other resource types may ignore it.
- Trending scores are whatever the Hub API returns and can change throughout the day.
- The public Hub API can rate-limit bursts. The Actor retries with backoff and honors `Retry-After`.
- This Actor reads the official Hub list APIs only. It does not download model weights or scrape model cards.

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official Hub models/datasets/Spaces APIs, trending default, hard timeouts.
