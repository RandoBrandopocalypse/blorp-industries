# US Federal Grants Radar

**Version:** 1.1 (upgraded 30 Nov 2026).
**Store listing:** [apify.com/circular_featherstar/us-federal-grants-radar](https://apify.com/circular_featherstar/us-federal-grants-radar)

## What it does

Lists open and forecasted U.S. federal grant opportunities from the official Grants.gov search API. It returns structured records (title, agency, status, dates, and links) without scraping the Grants.gov website.

## In this version (1.1, 30 Nov 2026)

- **Safety.** Polite per-host rate limits, a `maxRunSeconds` hard stop (default 5 minutes) that saves partial results, tighter min/max on integer inputs, and webhook URLs that must be https and cannot target private networks.
- **Privacy.** Emails and phone numbers in free text are redacted. Agency contact-email fields stay empty unless you turn on `includeContactEmails`.
- **Quality.** A stable `recordId` on every item, in-run deduplication, and uniform `scrapedAt` and `actorVersion` fields. Incremental mode (`onlyNewItems` + `stateKey`) returns only records that appeared since the last run.
## What's in this folder

A snapshot of the Actor source after the 30 Nov 2026 upgrade (code, tests, Dockerfile, input/output schemas, a sample dataset, changelog, Store listing notes, a pricing proposal that is **not enabled**, and the Store-facing description in `STORE-README.md`).

See [SYNC.md](../SYNC.md) for the re-copy record. All listings stay private until there is an explicit republish go-ahead.

Nothing in this snapshot is a Store publication, and there is no earnings claim attached to it.
