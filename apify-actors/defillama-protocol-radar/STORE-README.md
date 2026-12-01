# DeFiLlama Protocol Radar: TVL and yield-pool data

**Objective protocol TVL and yield-pool data** from the **official DeFiLlama public API**. No API key, no login, no HTML scraping.

This Actor is **data plumbing only**. It does not recommend trades, rank "best" yields, or predict returns. Figures are DeFiLlama's published snapshots and can change at any time.

Empty input (`{}`) uses `mode=protocols` and returns the 50 largest protocols by reported TVL in a few seconds, so scheduled runs and Apify's daily auto-test stay green.

## Why this one
- **Official public API only.** `GET https://api.llama.fi/protocols` and `GET https://yields.llama.fi/pools` ([docs](https://defillama.com/docs/api)). No key.
- **Filters:** `mode` (`protocols`, `yields`, or `both`), `chain`, `category`, `minTvlUsd`, `keyword`, `maxResults`.
- **Clean structured output:** name, symbol, category, chains, tvlUsd, change1d, change7d, apy (yield pools), url.
- **Does not hang.** Every HTTP call uses `AbortController` (default 12s). The whole fetch has an outer timeout (default 14s).

## Quick starts
**Default snapshot (top 50 protocols by TVL):**
```json
{}
```
**Ethereum lending protocols with at least $10M TVL:**
```json
{ "mode": "protocols", "chain": "Ethereum", "category": "Lending", "minTvlUsd": 10000000 }
```
**Yield pools on Arbitrum:**
```json
{ "mode": "yields", "chain": "Arbitrum", "maxResults": 50 }
```

## How the filters combine
All filters are ANDed. Protocols are filtered on official category and listed chains; yield pools are filtered on the pool's chain and exposure/project. Records are sorted by reported TVL, descending. In `both` mode the Actor splits `maxResults` so each side appears.

## Output (one dataset item per record)
`type` (`protocol` or `yield`), `name, symbol, category, chain, chains[], tvlUsd, change1d, change7d, apy, apyBase, apyReward, slug, url, description, source`.

For protocols, `change1d` / `change7d` are DeFiLlama's reported TVL percent changes. For yield pools, those fields are the reported 1-day and 7-day APY point changes, and `apy` is the reported pool APY.

## Who it's for
Crypto analysts, DeFi researchers and dashboards needing objective TVL and yield data.

## Example input
**Default (empty input works and is what the daily health check uses):**
```json
{}
```

**Scheduled alert, only new records since the last run:**
```json
{ "onlyNewItems": true, "stateKey": "my-daily-alert" }
```

## Example output (one item, trimmed)
```json
{
  "recordId": "3f1c0a9e5b7d2c4e6a8b",
  "type": "protocol",
  "name": "Binance CEX",
  "symbol": "BNB",
  "category": "CEX",
  "chain": "Multi-Chain",
  "chains": [
    "Ethereum",
    "Bitcoin",
    "Solana",
    "Binance",
    "Tron",
    "Ripple",
    "Zcash",
    "Arbitrum",
    "Doge",
    "Base",
    "Sui",
    "Aptos",
    "Near",
    "Plasma",
    "Arc",
    "Litecoin",
    "Avalanche",
    "Stellar",
    "TON",
    "Bitcoincash",
    "Algorand",
    "Polygon",
    "Hedera",
    "Polkadot",
    "Optimism",
    "Sonic",
    "World Chain",
    "Cardano",
    "Celo",
    "Sei",
    "Starknet",
    "Ronin",
    "Kava",
    "zkSync Era",
    "Chiliz",
    "Tezos",
    "Manta",
    "Klaytn",
    "Scroll",
    "Robinhood Chain",
    "Fantom",
    "Op_Bnb"
  ],
  "tvlUsd": 109876573641.15508,
  "change1d": 2.9769177119268306,
  "scrapedAt": "2026-11-30T23:00:00.000Z",
  "actorVersion": "1.1"
}
```

## Output fields
| Field | Type | Description / example |
|---|---|---|
| `recordId` | string | Stable ID for this record (hash of its source ID). Use it to dedupe across runs. |
| `type` | string | "protocol" |
| `name` | string | "Binance CEX" |
| `symbol` | string | "BNB" |
| `category` | string | "CEX" |
| `chain` | string | "Multi-Chain" |
| `chains` | array | ["Ethereum", "Bitcoin", "Solana", "Binance", "Tron", "Ripple… |
| `tvlUsd` | number | 109876573641.15508 |
| `change1d` | number | 2.9769177119268306 |
| `change7d` | number | -0.972439434372717 |
| `apy` | null | null |
| `apyBase` | null | null |
| `apyReward` | null | null |
| `slug` | string | "binance-cex" |
| `url` | string | "https://www.binance.com" |
| `description` | string | "Binance is a cryptocurrency exchange which is the largest e… |
| `source` | string | "defillama" |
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

**How do I get only new records?** Turn on `onlyNewItems` and schedule the Actor. Use a different `stateKey` for each schedule or filter set.

**Why did a run return fewer items than `maxResults`?** Your filters matched fewer records, the source had fewer, or `onlyNewItems` skipped ones you already have. Check the run's status message and `RUN_STATS`.

**Can I export to Sheets, Slack, or a database?** Yes. Use Apify integrations, webhooks, or the dataset API (JSON, CSV, Excel).

**Is the data official?** It is copied from the official source as published. Always check the linked source record before acting on it.

## Pricing
This Actor is currently free to use apart from normal Apify platform usage. If pricing is added later, it will be announced here and in the changelog first.

## Honest limits
- These are **reported snapshots**, not audited on-chain balances, and not a recommendation to buy, sell, or deposit anything.
- The official catalogs are large (thousands of protocols and yield pools). This Actor downloads the official lists, then filters and caps locally. A default protocols-only run stays well under the 15-second auto-test budget.
- Category names follow DeFiLlama's own labels (for example `DEX`, `Lending`, `Liquid Staking`, `CEX`).
- Public APIs can rate-limit bursts. The Actor retries with backoff and honors `Retry-After`.

## Changelog
- **1.1 (Nov 30, 2026):** Safety and quality upgrade. Polite per-host rate limiting, hard run-time limit (`maxRunSeconds`), stricter input limits, stable `recordId` with in-run de-duplication, `onlyNewItems` incremental mode, email/phone redaction, uniform `scrapedAt`/`actorVersion` fields, documented dataset fields and an "All fields" view, clearer error messages, and a `RUN_STATS` record.
- **1.0 (Nov 26, 2026):** First release. Official DeFiLlama protocols and yield pools, chain/category/TVL filters, hard timeouts.
