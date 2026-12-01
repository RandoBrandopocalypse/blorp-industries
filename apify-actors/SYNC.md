# Actor source snapshots

This folder holds source snapshots of the 15 Apify Actors. After an Actor upgrade, re-copy from the matching local source directory into `apify-actors/<slug>/`, replacing the previous snapshot.

## Source map

| Portfolio folder | Local source folder |
|---|---|
| `ai-jobs-radar` | `apify-actor` |
| `mcp-server-radar` | `apify-actor-2` |
| `llm-pricing-models-radar` | `apify-actor-3` |
| `hn-hiring-launch-radar` | `apify-actor-4` |
| `us-federal-grants-radar` | `apify-actor-5` |
| `federal-register-radar` | `apify-actor-6` |
| `sec-edgar-fundraising-radar` | `apify-actor-7` |
| `clinical-trials-radar` | `apify-actor-8` |
| `openfda-safety-radar` | `apify-actor-9` |
| `cve-exploit-radar` | `apify-actor-10` |
| `huggingface-trending-radar` | `apify-actor-11` |
| `arxiv-ai-research-radar` | `apify-actor-12` |
| `package-release-radar` | `apify-actor-13` |
| `openalex-research-radar` | `apify-actor-14` |
| `defillama-protocol-radar` | `apify-actor-15` |

Leave these out of the copy:

- `storage/`, `node_modules/`, `.env`, `.env.*`
- `test-results/`, `test-results-v2/`, `web-ide-paste/`, `*.zip`
- internal ops notes: `PRICING.md`, `PUBLISH-STEPS.md`, `READY.md`, `VERIFY.md`, `RESEARCH.md`
- owner-specific run inputs and non-runtime helper scripts
- `internal-notes/`

After a copy, keep this folder's short `README.md` (the "what it does" page), replace `STORE-README.md` with the Actor's own Store-facing `README.md` if it changed, and re-scan for secrets before any public push.

## Last snapshot

- First copy: 30 Nov 2026 (pre-upgrade)
- Upgrade re-copy: 30 Nov 2026 — AI Jobs Radar **2.2**, MCP Server Radar **1.2**, the other 13 Actors **1.1**
- `example-dataset.json` files in this tree are post-upgrade samples (contact-email fields empty). `STORE-LISTING.md` and `CHANGELOG.md` are part of the upgraded package.
