# OpenAlex Research Radar

**Version:** 1.1 (upgraded 30 Nov 2026).
**Store listing:** relaunching soon. Intended URL after relaunch: [apify.com/circular_featherstar/openalex-research-radar](https://apify.com/circular_featherstar/openalex-research-radar)

## What it does

Searches scholarly works and funders through the official OpenAlex API. The output is a structured list of publications and funding organizations, useful as a research or grant-lead feed. No API key is required.

## In this version (1.1, 30 Nov 2026)

- **Safety.** Polite per-host rate limits, a `maxRunSeconds` hard stop (default 5 minutes) that saves partial results, tighter min/max on integer inputs, and webhook URLs that must be https and cannot target private networks.
- **Privacy.** Emails and phone numbers in free text are redacted.
- **Quality.** A stable `recordId` on every item, in-run deduplication, and uniform `scrapedAt` and `actorVersion` fields. Incremental mode (`onlyNewItems` + `stateKey`) returns only records that appeared since the last run.
## What's in this folder

A snapshot of the Actor source after the 30 Nov 2026 upgrade (code, tests, Dockerfile, input/output schemas, a sample dataset, changelog, Store listing notes, a pricing proposal that is **not enabled**, and the Store-facing description in `STORE-README.md`).

See [SYNC.md](../SYNC.md) for the re-copy record. All listings stay private until there is an explicit republish go-ahead.

Nothing in this snapshot is a Store publication, and there is no earnings claim attached to it.
