import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import {
    fetchFederalRegister, startDateFromDaysBack, looksLikeAgencySlug,
    DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_SOURCE_TIMEOUT_MS,
} from './sources.js';
import { normalizeMany, normalizeTypeCodes } from './normalize.js';
import { applyFilters } from './filter.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const {
    keyword = '',
    documentTypes = [],
    agency = '',
    daysBack = 7,
    significantOnly = false,
    maxResults = 50,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = input;

const cap = Math.max(1, Math.min(1000, Number(maxResults) || 50));
const reqMs = Math.max(3000, Math.min(30000, Number(requestTimeoutMs) || DEFAULT_REQUEST_TIMEOUT_MS));
const srcMs = Math.max(5000, Math.min(60000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));
const types = normalizeTypeCodes(documentTypes);
const startDate = startDateFromDaysBack(daysBack === undefined || daysBack === null || daysBack === '' ? 7 : daysBack);
const agencyStr = String(agency || '').trim();
const agencySlug = looksLikeAgencySlug(agencyStr) ? agencyStr : '';

log.info(`Fetching official Federal Register (daysBack=${daysBack ?? 7}, startDate=${startDate || '(none)'}, types=${types.join(',') || '(all)'}, maxResults=${cap}).`);

const fetchCap = agencyStr && !agencySlug ? Math.min(1000, Math.max(cap * 5, 100)) : cap;
const fetchResult = await fetchFederalRegister({
    keyword: String(keyword || '').trim(),
    documentTypes: types,
    agencySlug,
    startDate: startDate || '',
    significantOnly: Boolean(significantOnly),
    maxRecords: fetchCap,
    requestTimeoutMs: reqMs,
    sourceTimeoutMs: srcMs,
});

if (fetchResult.error) log.warning(`Federal Register fetch ended early: ${fetchResult.error}`);
log.info(`Federal Register returned ${fetchResult.fetched} documents in ${fetchResult.pages} page(s), ${fetchResult.ms}ms (timedOut=${fetchResult.timedOut}, catalogCount=${fetchResult.totalCount}).`);

if (!fetchResult.fetched) {
    throw new Error('Federal Register API returned no documents. Refusing to finish with an empty dataset.');
}

const normalized = normalizeMany(fetchResult.documents);
const applied = applyFilters(normalized, {
    keyword: '', // already applied by the official API when set
    documentTypes: [], // already applied by the official API when set
    agency: agencySlug ? '' : agencyStr, // only client-filter when we could not pass a slug
    significantOnly: false, // already applied by the official API when set
}, { maxResults: cap });

if (!applied.documents.length) {
    throw new Error('Filters produced no Federal Register documents. Default (empty) input should never hit this path.');
}

let pushed = 0;
let chargeLimitHit = false;
for (const doc of applied.documents) {
    const res = await Actor.pushData(doc);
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
    startDate: fetchResult.startDate,
    fetched: fetchResult.fetched,
    pages: fetchResult.pages,
    totalCount: fetchResult.totalCount,
    fetchMs: fetchResult.ms,
    timedOut: fetchResult.timedOut,
    fetchError: fetchResult.error || null,
    afterNormalize: normalized.length,
    matchingFilters: applied.matched,
    documentsOutput: pushed,
    truncatedToMaxResults: applied.truncated || chargeLimitHit,
    chargeLimitHit,
    filters: {
        keyword: String(keyword || '').trim() || null,
        documentTypes: types,
        agency: agencyStr || null,
        daysBack: Number(daysBack) || 0,
        significantOnly: Boolean(significantOnly),
    },
};
await Actor.setValue('OUTPUT', summary);
log.info(`Done. Fetched ${fetchResult.fetched}, matched ${applied.matched}, output ${pushed}.`);
await Actor.exit();
