# LLM Pricing & Models Radar: live OpenRouter prices, context windows, and capabilities

**Compare live LLM prices in clean USD per 1 million tokens** — plus context windows, providers, modalities, and tool-calling support — from the **official OpenRouter models API**. No API key, no login, no HTML scraping.

Empty input (`{}`) returns a rich newest-first snapshot (default 100 models) in a few seconds, so scheduled runs and Apify's daily auto-test stay green.

## Why this one
- **Official public API only.** `GET https://openrouter.ai/api/v1/models` ([docs](https://openrouter.ai/docs/api-reference/models/get-models)). No key.
- **Prices you can actually sort on.** OpenRouter lists USD per token; this Actor converts prompt, completion, cache, image, and audio rates into **USD per 1M tokens**. `webSearchPriceUsd` is left as a per-request USD figure, because that is how OpenRouter publishes it.
- **Filters that matter for builders and buyers:**
  - `provider`: org slug (`openai`, `anthropic`, `google`, `meta-llama`, …)
  - `keyword`: id, name, description
  - `minContextLength` / `maxContextLength`
  - `maxInputPricePer1M` / `maxOutputPricePer1M`
  - `modality`: text, image, audio, or tools (function calling)
  - `freeOnly`: $0 input and $0 output, or an id ending in `:free`
  - `sortBy`: newest, cheapest_input, cheapest_output, largest_context
- **Does not hang.** Every HTTP call uses `AbortController` (default 12s). The whole fetch has an outer timeout (default 14s).

## Quick starts
**Default snapshot (newest 100 models):**
```json
{}
```
**Cheapest OpenAI-class models with at least 128k context:**
```json
{ "provider": "openai", "minContextLength": 128000, "sortBy": "cheapest_input", "maxResults": 50 }
```
**Free models that can call tools:**
```json
{ "freeOnly": true, "modality": "tools", "sortBy": "largest_context" }
```
**Image-capable models under $1 / 1M input tokens:**
```json
{ "modality": "image", "maxInputPricePer1M": 1, "sortBy": "cheapest_input" }
```

## How the filters combine
All filters are ANDed. `provider` matches the org slug (the part of the OpenRouter id before the slash) and accepts a comma-separated list. Prices are compared after the per-1M conversion. Models missing a price fail a max-price filter rather than slipping through as "unknown."

## Output (one dataset item per model)
`id, canonicalSlug, name, provider, description, createdAt, created, contextLength, maxCompletionTokens, inputPricePer1M, outputPricePer1M, cacheReadPricePer1M, cacheWritePricePer1M, imagePricePer1M, imageOutputPricePer1M, audioPricePer1M, audioOutputPricePer1M, webSearchPriceUsd, isFree, modality, inputModalities[], outputModalities[], supportsTools, supportsReasoning, isModerated, tokenizer, supportedParameters[], huggingFaceId, knowledgeCutoff, expirationDate, openrouterUrl, source`.

## Who it's for
AI engineers, FinOps and procurement teams comparing LLM prices, context windows and capabilities.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new models since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "id": "inclusionai/lingsante-3.1-air-vl",
  "canonicalSlug": "inclusionai/lingsante-3.1-air-vl-20261126",
  "name": "inclusionAI: LingSante 3.1 Air VL",
  "provider": "inclusionai",
  "description": "LingSante 3.1 Air VL is inclusionAI's medical vision-language model, a 124B total / 5.5B active MoE. It takes text and up to 16 images (scans, skin and meal photos, lab...",
  "createdAt": "2026-11-26T15:01:24.000Z",
  "created": 1795705284,
  "contextLength": 131072,
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `id` | string | "inclusionai/lingsante-3.1-air-vl" |
| `canonicalSlug` | string | "inclusionai/lingsante-3.1-air-vl-20261126" |
| `name` | string | "inclusionAI: LingSante 3.1 Air VL" |
| `provider` | string | "inclusionai" |
| `description` | string | "LingSante 3.1 Air VL is inclusionAI's medical vision-langua… |
| `createdAt` | string | "2026-11-26T15:01:24.000Z" |
| `created` | number | 1795705284 |
| `contextLength` | number | 131072 |
| `maxCompletionTokens` | number | 32768 |
| `inputPricePer1M` | number | 0.06 |
| `outputPricePer1M` | number | 0.18 |
| `cacheReadPricePer1M` | number | 0.012 |
| `cacheWritePricePer1M` | null | null |
| `imagePricePer1M` | null | null |
| `imageOutputPricePer1M` | null | null |
| `audioPricePer1M` | null | null |
| `audioOutputPricePer1M` | null | null |
| `webSearchPriceUsd` | null | null |
| `isFree` | boolean | false |
| `modality` | string | "text+image->text" |
| `inputModalities` | array | ["text", "image"] |
| `outputModalities` | array | ["text"] |
| `supportsTools` | boolean | true |
| `supportsReasoning` | boolean | true |
| `isModerated` | boolean | false |
| `tokenizer` | string | "Other" |
| `supportedParameters` | array | ["frequency_penalty", "include_reasoning", "logit_bias", "ma… |
| `huggingFaceId` | string | "inclusionAI/LingSante-3.1-air-VL" |
| `knowledgeCutoff` | null | null |
| `expirationDate` | null | null |
| `openrouterUrl` | string | "https://openrouter.ai/inclusionai/lingsante-3.1-air-vl" |
| `source` | string | "openrouter-models" |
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

**How do I get only new models?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Pricing
This Actor is currently free to use apart from normal Apify platform usage. If pricing is added later, it will be announced here and in the changelog first.

## Honest limits
- Prices are **OpenRouter's advertised catalog rates**, not a guarantee of what a provider will bill you at inference time, and they can change between runs.
- Image, audio, and cache rates are converted with the same per-token → per-1M rule as text. Web search is a per-request USD amount and is not multiplied.
- `provider` is the OpenRouter org slug (`google`, `openai`), not a cloud-billing account name.
- Public APIs can rate-limit bursts. The Actor retries with backoff and honors `Retry-After`.

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official OpenRouter models API, per-1M USD prices, provider/keyword/context/price/modality filters, hard timeouts.
