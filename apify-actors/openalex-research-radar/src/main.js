import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { fetchOpenAlex, normalizeSortBy, DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_SOURCE_TIMEOUT_MS } from './sources.js';
import { normalizeMany } from './normalize.js';
import { applyFilters, normalizeEntity } from './filter.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const {
    entity = 'works',
    search = '',
    fromYear = 0,
    openAccessOnly = false,
    minCitations = 0,
    sortBy = 'publication_date:desc',
    maxResults = 50,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = input;

const kind = normalizeEntity(entity);
const cap = Math.max(1, Math.min(200, Number(maxResults) || 50));
const reqMs = Math.max(3000, Math.min(30000, Number(requestTimeoutMs) || DEFAULT_REQUEST_TIMEOUT_MS));
const srcMs = Math.max(5000, Math.min(60000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));
const sort = normalizeSortBy(sortBy, kind);
const q = String(search || '').trim();

log.info(`Fetching official OpenAlex ${kind} (sort=${sort}, maxResults=${cap}).`);

const fetchResult = await fetchOpenAlex({
    entity: kind,
    search: q,
    fromYear: Number(fromYear) || 0,
    openAccessOnly: Boolean(openAccessOnly),
    minCitations: Number(minCitations) || 0,
    sortBy: sort,
    perPage: cap,
    requestTimeoutMs: reqMs,
    sourceTimeoutMs: srcMs,
});

if (fetchResult.error) log.warning(`OpenAlex fetch ended early: ${fetchResult.error}`);
log.info(`OpenAlex returned ${fetchResult.results.length} ${kind} in ${fetchResult.ms}ms (timedOut=${fetchResult.timedOut}, catalogCount=${fetchResult.meta?.count}).`);

if (!fetchResult.results.length) {
    throw new Error('OpenAlex API returned no results. Default (empty) input should never hit this path.');
}

const normalized = normalizeMany(fetchResult.results, kind);
// Server already applied search/year/oa/citations when set; only cap here.
const applied = applyFilters(normalized, {}, { maxResults: cap });

if (!applied.items.length) {
    throw new Error('Filters produced no OpenAlex records. Default (empty) input should never hit this path.');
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
    entity: kind,
    source: 'openalex',
    sourceUrl: fetchResult.url,
    fetchMs: fetchResult.ms,
    timedOut: fetchResult.timedOut,
    fetchError: fetchResult.error || null,
    catalogCount: fetchResult.meta?.count ?? null,
    fetched: fetchResult.results.length,
    afterNormalize: normalized.length,
    matched: applied.matched,
    recordsOutput: pushed,
    truncatedToMaxResults: applied.truncated || chargeLimitHit,
    chargeLimitHit,
    sortBy: sort,
    filters: {
        search: q || null,
        fromYear: Number(fromYear) || null,
        openAccessOnly: Boolean(openAccessOnly),
        minCitations: Number(minCitations) || null,
    },
};
await Actor.setValue('OUTPUT', summary);
log.info(`Done. Fetched ${fetchResult.results.length}, output ${pushed}.`);
await Actor.exit();
