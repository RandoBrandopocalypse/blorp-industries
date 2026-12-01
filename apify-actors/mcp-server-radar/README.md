# MCP Server Radar

**Version:** 1.2 (patched 30 Nov 2026).
**Store listing:** [apify.com/circular_featherstar/mcp-server-radar](https://apify.com/circular_featherstar/mcp-server-radar)

## What it does

Lists and filters MCP servers (plug-ins that connect AI agents to other tools) from the official Model Context Protocol registry. It can return a snapshot or only the servers that appeared since the last run. No API key is required; it uses the registry's public API, not HTML scraping.

A default run (`{}`) now returns a 100-item snapshot (`mode: "all"`, `maxResults: 100`). Alerts still work: set `mode: "new"` with a `stateKey` to get only servers that appeared since the last run.

## In this version (1.2, 30 Nov 2026)

- **Default-run fix.** Earlier defaults used alert mode (`mode: "new"`), so a repeat Console run returned only what was new since the last run (sometimes 1 item) and looked broken. Defaults are now a normal snapshot. The status message reports how many servers were new vs. matching when alerts are on.
- **Safety.** Polite per-host rate limits, a `maxRunSeconds` hard stop (default 5 minutes) that saves partial results, tighter min/max on integer inputs, and webhook URLs that must be https and cannot target private networks.
- **Privacy.** Emails and phone numbers in free text are redacted.
- **Quality.** A stable `recordId` on every item, in-run deduplication, and uniform `scrapedAt` and `actorVersion` fields. This Actor keeps its own alert/state mode rather than the shared incremental layer.

## What's in this folder

A snapshot of the Actor source after the 30 Nov 2026 upgrade and the 1.2 default-run patch (code, tests, Dockerfile, input/output schemas, a sample dataset, changelog, Store listing notes, a pricing proposal that is **not enabled**, and the Store-facing description in `STORE-README.md`).

See [SYNC.md](../SYNC.md) for the re-copy record. All listings stay private until there is an explicit republish go-ahead.

Nothing in this snapshot is a Store publication, and there is no earnings claim attached to it.
