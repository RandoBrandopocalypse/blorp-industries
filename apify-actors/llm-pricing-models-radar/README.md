# LLM Pricing & Models Radar

**Version:** 1.1 (upgraded 30 Nov 2026).
**Store listing:** [apify.com/circular_featherstar/llm-pricing-models-radar](https://apify.com/circular_featherstar/llm-pricing-models-radar)

## What it does

Reads live model prices, context windows, and capabilities from the official OpenRouter models API. It converts per-token rates into USD per 1 million tokens so the results are easy to sort and compare, and it can filter or export the list. No API key is required.

## In this version (1.1, 30 Nov 2026)

- **Safety.** Polite per-host rate limits, a `maxRunSeconds` hard stop (default 5 minutes) that saves partial results, tighter min/max on integer inputs, and webhook URLs that must be https and cannot target private networks.
- **Privacy.** Emails and phone numbers in free text are redacted.
- **Quality.** A stable `recordId` on every item, in-run deduplication, and uniform `scrapedAt` and `actorVersion` fields. Incremental mode (`onlyNewItems` + `stateKey`) returns only records that appeared since the last run.
## What's in this folder

A snapshot of the Actor source after the 30 Nov 2026 upgrade (code, tests, Dockerfile, input/output schemas, a sample dataset, changelog, Store listing notes, a pricing proposal that is **not enabled**, and the Store-facing description in `STORE-README.md`).

See [SYNC.md](../SYNC.md) for the re-copy record. All listings stay private until there is an explicit republish go-ahead.

Nothing in this snapshot is a Store publication, and there is no earnings claim attached to it.
