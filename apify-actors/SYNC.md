# Actor source snapshots

Each folder under `apify-actors/` is a source snapshot of one of the 15 Apify Actors. After an Actor upgrade, its folder is re-copied from the Actor's working directory and replaces the previous snapshot.

## Shared hardening layer

`src/hardening.js` is the same file in every Actor. The one copy to edit is `_shared/hardening.js`. After editing it, run `node apify-actors/_shared/sync-hardening.mjs` to copy it into each Actor. CI runs the same script with `--check` and fails if any Actor's copy differs. Actors that buffer results can set `globalThis.__radarFlush` (AI Jobs Radar does); in the other Actors that hook does nothing.

## Snapshot rules

Left out of every snapshot:

- `storage/`, `node_modules/`, `.env`, `.env.*`
- `test-results/`, `test-results-v2/`, `web-ide-paste/`, `*.zip`
- internal working notes
- owner-specific run inputs and non-runtime helper scripts

After a copy, keep this folder's short `README.md` (the "what it does" page), replace `STORE-README.md` with the Actor's own Store-facing `README.md` if it changed, and re-scan for secrets before any public push.

## Last snapshot

- First copy: 30 Nov 2026 (pre-upgrade)
- Upgrade re-copy: 30 Nov 2026 — AI Jobs Radar **2.2**, MCP Server Radar **1.2**, the other 13 Actors **1.1**
- `example-dataset.json` files in this tree are post-upgrade samples (contact-email fields empty). `STORE-LISTING.md` and `CHANGELOG.md` are part of the upgraded package.
