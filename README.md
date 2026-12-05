# Work I can show

*This is not the résumé of a finished career.*

[![actors-tests](https://github.com/RandoBrandopocalypse/blorp-industries/actions/workflows/actors-tests.yml/badge.svg)](https://github.com/RandoBrandopocalypse/blorp-industries/actions/workflows/actors-tests.yml)

I'm Brandon, an architect who directs AI builders. I design operating rules for AI agent teams: the layer that decides what a bot may do, when it has to stop and wait for a person's yes, and how you can later see what happened. I write the way a shop floor has to run: short rules, one owner, a clear stop condition, and a handoff someone else can pick up.

I'm not a traditional software engineer. The samples and tools in this repo were built with AI builders under my direction and documented by me. For the safety tools themselves, see the [keymaker portfolio](https://github.com/RandoBrandopocalypse).

## What's here

- **[Upwork samples](upwork-samples/)** — portfolio writing for a fictional shop, Northline Goods.
  - A [shared core rulebook, two bot specs, and a short case study](upwork-samples/01-operating-rules/)
  - A [high-risk action SOP](upwork-samples/02-high-risk-action-sop/) (when an agent may act, must hold, or must refuse)
- **[Apify Actors](apify-actors/)** — fifteen "radar" tools that pull fresh public data (jobs, grants, filings, model prices, and similar feeds) into structured lists. Source for each Actor is in its own folder. As of the 30 Nov 2026 snapshot, the first five Store listings were live (unmonetized) and the rest were relaunching; check each Actor's page for its current state.

## How to read this

The Northline Goods material is a generic rewrite of an operating-rules pattern. It is not a live system, and it contains no customer data, credentials, or real financial figures.

The Actors talk to official public APIs, and each one has offline unit tests that CI runs on Node 24. They are shown here as source snapshots of the 30 Nov 2026 upgrade (AI Jobs Radar 2.2; MCP Server Radar 1.2; the others 1.1). See [apify-actors/SYNC.md](apify-actors/SYNC.md).

This repo is a portfolio, not a catalog of results. There are no earnings claims.

License: MIT (see [LICENSE](LICENSE)).

Named after the noise I made ("Bleep BLORP").
