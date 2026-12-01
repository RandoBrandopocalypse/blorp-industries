# HN Hiring & Launch Radar

**Version:** 1.1 (upgraded 30 Nov 2026).
**Store listing:** [apify.com/circular_featherstar/hn-hiring-launch-radar](https://apify.com/circular_featherstar/hn-hiring-launch-radar)

## What it does

Collects hiring threads and launch posts from Hacker News, including the monthly Who Is Hiring thread and Show HN posts. The output is a structured list you can schedule and filter, using HN's public API.

## In this version (1.1, 30 Nov 2026)

- **Safety.** Polite per-host rate limits, a `maxRunSeconds` hard stop (default 5 minutes) that saves partial results, tighter min/max on integer inputs, and webhook URLs that must be https and cannot target private networks.
- **Privacy.** Emails and phone numbers in free text are redacted. Contact-email fields stay empty unless you turn on `includeContactEmails`.
- **Quality.** A stable `recordId` on every item, in-run deduplication, and uniform `scrapedAt` and `actorVersion` fields. Incremental mode (`onlyNewItems` + `stateKey`) returns only records that appeared since the last run.
## What's in this folder

A snapshot of the Actor source after the 30 Nov 2026 upgrade (code, tests, Dockerfile, input/output schemas, a sample dataset, changelog, Store listing notes, a pricing proposal that is **not enabled**, and the Store-facing description in `STORE-README.md`).

See [SYNC.md](../SYNC.md) for the re-copy record. All listings stay private until there is an explicit republish go-ahead.

Nothing in this snapshot is a Store publication, and there is no earnings claim attached to it.
