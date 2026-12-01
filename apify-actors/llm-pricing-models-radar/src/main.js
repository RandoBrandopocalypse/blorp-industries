import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { fetchOpenRouterModels, DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_SOURCE_TIMEOUT_MS } from './sources.js';
import { normalizeMany } from './normalize.js';
import { applyFilters, normalizeSortBy } from './filter.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const {
    provider = '',
    keyword = '',
    minContextLength = 0,
    maxContextLength = 0,
    maxInputPricePer1M = null,
    maxOutputPricePer1M = null,
    modality = '',
    freeOnly = false,
    sortBy = 'newest',
    maxResults = 100,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = input;

const cap = Math.max(1, Math.min(5000, Number(maxResults) || 100));
const reqMs = Math.max(3000, Math.min(30000, Number(requestTimeoutMs) || DEFAULT_REQUEST_TIMEOUT_MS));
const srcMs = Math.max(5000, Math.min(60000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));
const sort = normalizeSortBy(sortBy);

const filters = {
    provider,
    keyword,
    minContextLength: Number(minContextLength) || 0,
    maxContextLength: Number(maxContextLength) || 0,
    maxInputPricePer1M,
    maxOutputPricePer1M,
    modality,
    freeOnly: Boolean(freeOnly),
};

log.info(`Fetching official OpenRouter models (provider=${provider || '(any)'}, keyword=${keyword || '(none)'}, sortBy=${sort}, maxResults=${cap}).`);

const fetchResult = await fetchOpenRouterModels({
    requestTimeoutMs: reqMs,
    sourceTimeoutMs: srcMs,
});

if (fetchResult.error) log.warning(`OpenRouter fetch ended early: ${fetchResult.error}`);
log.info(`OpenRouter returned ${fetchResult.fetched} raw models in ${fetchResult.pages} page(s), ${fetchResult.ms}ms (timedOut=${fetchResult.timedOut}).`);

if (!fetchResult.fetched) {
    throw new Error('OpenRouter models API returned no models. Refusing to finish with an empty dataset.');
}

const normalized = normalizeMany(fetchResult.models);
const applied = applyFilters(normalized, filters, { sortBy: sort, maxResults: cap });

if (!applied.models.length) {
    log.warning('Filters produced no models. Default (empty) input should never hit this path.');
}

let pushed = 0;
let chargeLimitHit = false;
for (const m of applied.models) {
    const res = await Actor.pushData(m);
    pushed++;
    if (res && res.eventChargeLimitReached) {
        chargeLimitHit = true;
        log.info('Your max-charge limit for this run was reached; stopping.');
        break;
    }
}

const summary = {
    finishedAt: new Date().toISOString(),
    source: fetchResult.source,
    sourceUrl: fetchResult.url,
    fetched: fetchResult.fetched,
    pages: fetchResult.pages,
    fetchMs: fetchResult.ms,
    timedOut: fetchResult.timedOut,
    fetchError: fetchResult.error || null,
    afterNormalize: normalized.length,
    matchingFilters: applied.matched,
    modelsOutput: pushed,
    truncatedToMaxResults: applied.truncated || chargeLimitHit,
    chargeLimitHit,
    sortBy: sort,
    filters: {
        provider: provider || null,
        keyword: keyword || null,
        minContextLength: filters.minContextLength || null,
        maxContextLength: filters.maxContextLength || null,
        maxInputPricePer1M: maxInputPricePer1M ?? null,
        maxOutputPricePer1M: maxOutputPricePer1M ?? null,
        modality: modality || null,
        freeOnly: Boolean(freeOnly),
    },
};
await Actor.setValue('OUTPUT', summary);
log.info(`Done. Fetched ${fetchResult.fetched}, matched ${applied.matched}, output ${pushed}.`);
await Actor.exit();
