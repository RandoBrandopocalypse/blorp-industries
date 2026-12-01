import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { fetchSecFilings, nearestCount, DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_SOURCE_TIMEOUT_MS } from './sources.js';
import { normalizeMany } from './normalize.js';
import { applyFilters, normalizeMode } from './filter.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const {
    mode = 'both',
    keyword = '',
    maxResults = 50,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = input;

const resolvedMode = normalizeMode(mode);
const cap = Math.max(1, Math.min(500, Number(maxResults) || 50));
const reqMs = Math.max(3000, Math.min(30000, Number(requestTimeoutMs) || DEFAULT_REQUEST_TIMEOUT_MS));
const srcMs = Math.max(5000, Math.min(60000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));
const kw = String(keyword || '').trim();
const count = nearestCount(Math.max(80, Math.min(100, kw ? Math.max(100, cap * 2) : cap * 2)));

log.info(`Fetching official SEC EDGAR recent filings (mode=${resolvedMode}, maxResults=${cap}).`);

const fetchResult = await fetchSecFilings({
    mode: resolvedMode,
    count,
    requestTimeoutMs: reqMs,
    sourceTimeoutMs: srcMs,
});

if (fetchResult.error) log.warning(`SEC EDGAR fetch ended early: ${fetchResult.error}`);
log.info(`SEC EDGAR fetch in ${fetchResult.ms}ms: ${fetchResult.formD.length} Form D entries, ${fetchResult.form8k.length} 8-K entries (timedOut=${fetchResult.timedOut}).`);

const formD = normalizeMany(fetchResult.formD, { modeHint: 'form_d' });
const form8k = normalizeMany(fetchResult.form8k, { modeHint: '8k' });
const applied = applyFilters({
    formD,
    form8k,
    keyword: kw,
    mode: resolvedMode,
    maxResults: cap,
});

if (!applied.items.length) {
    throw new Error('SEC EDGAR returned no structured filings for this input. Default (empty) input should never hit this path.');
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
    source: 'sec-edgar',
    sourceUrls: fetchResult.urls,
    fetchMs: fetchResult.ms,
    timedOut: fetchResult.timedOut,
    fetchError: fetchResult.error || null,
    rawFormD: fetchResult.formD.length,
    raw8k: fetchResult.form8k.length,
    formDNormalized: formD.length,
    form8kNormalized: form8k.length,
    matchedFormD: applied.matchedFormD,
    matched8k: applied.matched8k,
    filingsOutput: pushed,
    truncatedToMaxResults: applied.truncated || chargeLimitHit,
    chargeLimitHit,
    filters: { keyword: kw || null },
};
await Actor.setValue('OUTPUT', summary);
log.info(`Done. Form D ${formD.length}, 8-K ${form8k.length}, output ${pushed}.`);
await Actor.exit();
