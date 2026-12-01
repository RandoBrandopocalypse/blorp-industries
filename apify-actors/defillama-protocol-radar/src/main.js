import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { fetchDefiLlama, normalizeMode, DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_SOURCE_TIMEOUT_MS } from './sources.js';
import { normalizeProtocol, normalizeYield } from './normalize.js';
import { applyFilters } from './filter.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const {
    mode = 'protocols',
    chain = '',
    category = '',
    minTvlUsd = 0,
    keyword = '',
    maxResults = 50,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = input;

const resolvedMode = normalizeMode(mode);
const cap = Math.max(1, Math.min(500, Number(maxResults) || 50));
const reqMs = Math.max(3000, Math.min(30000, Number(requestTimeoutMs) || DEFAULT_REQUEST_TIMEOUT_MS));
const srcMs = Math.max(5000, Math.min(60000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));
const filters = {
    chain: String(chain || '').trim(),
    category: String(category || '').trim(),
    minTvlUsd: Number(minTvlUsd) || 0,
    keyword: String(keyword || '').trim(),
};

log.info(`Fetching official DeFiLlama data (mode=${resolvedMode}, maxResults=${cap}).`);

const fetchResult = await fetchDefiLlama({
    mode: resolvedMode,
    requestTimeoutMs: reqMs,
    sourceTimeoutMs: srcMs,
});

if (fetchResult.error) log.warning(`DeFiLlama fetch ended early: ${fetchResult.error}`);
log.info(`DeFiLlama in ${fetchResult.ms}ms: ${fetchResult.protocols.length} protocols, ${fetchResult.yields.length} yield pools (timedOut=${fetchResult.timedOut}).`);

const protocols = (fetchResult.protocols || []).map(normalizeProtocol).filter(Boolean);
const yields = (fetchResult.yields || []).map(normalizeYield).filter(Boolean);
const applied = applyFilters({ protocols, yields, filters, mode: resolvedMode, maxResults: cap });

if (!applied.items.length) {
    throw new Error('DeFiLlama API returned no records for this input. Default (empty) input should never hit this path.');
}

let pushed = 0;
let chargeLimitHit = false;
for (const item of applied.items) {
    const res = await Actor.pushData(item);
    pushed++;
    if (res && res.eventChargeLimitReached) {
        chargeLimitHit = true;
        log.info('Your max-charge limit for this run was reached; stopping.');
        break;
    }
}

const summary = {
    finishedAt: new Date().toISOString(),
    mode: resolvedMode,
    source: 'defillama',
    sourceUrls: fetchResult.urls,
    fetchMs: fetchResult.ms,
    timedOut: fetchResult.timedOut,
    fetchError: fetchResult.error || null,
    rawProtocols: fetchResult.protocols.length,
    rawYields: fetchResult.yields.length,
    protocolsNormalized: protocols.length,
    yieldsNormalized: yields.length,
    matchedProtocols: applied.matchedProtocols,
    matchedYields: applied.matchedYields,
    recordsOutput: pushed,
    truncatedToMaxResults: applied.truncated || chargeLimitHit,
    chargeLimitHit,
    filters,
};
await Actor.setValue('OUTPUT', summary);
log.info(`Done. Protocols ${protocols.length}, yields ${yields.length}, output ${pushed}.`);
await Actor.exit();
