# AI Jobs Radar

**Version:** 2.2 (patched 30 Nov 2026).
**Store listing:** [apify.com/circular_featherstar/ai-jobs-radar](https://apify.com/circular_featherstar/ai-jobs-radar)

## What it does

Pulls new job postings from public Greenhouse, Lever, and Ashby career boards. A built-in list covers hundreds of AI labs and tooling companies, or you can point it at any company that hires through those boards. Each result is labeled with a role category, remote-US eligibility, and a parsed salary range when the posting includes one.

A default run (`{}`) now returns a 100-item snapshot (`mode: "all"`, `maxResults: 100`). Alerts still work: set `mode: "new"` with a `stateKey` to get only openings that appeared since the last run.

## In this version (2.2, 30 Nov 2026)

- **Default-run fix.** Earlier defaults used alert mode (`mode: "new"`), so a repeat Console run returned only what was new since the last run (sometimes 1 item) and looked broken. Defaults are now a normal snapshot. The status message reports how many jobs were new vs. matching when alerts are on.
- **Safety.** Polite per-host rate limits, a `maxRunSeconds` hard stop (default 5 minutes) that saves partial results, tighter min/max on integer inputs, and webhook URLs that must be https and cannot target private networks. Fetching stops starting new boards at about 70% of the time cap so the run can finish with data.
- **Privacy.** Emails and phone numbers in free text are redacted.
- **Quality.** A stable `recordId` on every item, in-run deduplication, and uniform `scrapedAt` and `actorVersion` fields. This Actor keeps its own alert/state mode rather than the shared incremental layer.

A generic `excludeCompanies` input (empty by default) lets you skip named boards; there is no hard-coded company blocklist.

## What's in this folder

A snapshot of the Actor source after the 30 Nov 2026 upgrade and the 2.2 default-run patch (code, tests, Dockerfile, input/output schemas, a sample dataset, changelog, Store listing notes, a pricing proposal that is **not enabled**, and the Store-facing description in `STORE-README.md`).

See [SYNC.md](../SYNC.md) for the re-copy record. All listings stay private until there is an explicit republish go-ahead.

Nothing in this snapshot is a Store publication, and there is no earnings claim attached to it.
