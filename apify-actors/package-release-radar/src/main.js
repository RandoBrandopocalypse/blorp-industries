import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { fetchReleases, ECOSYSTEMS, DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_SOURCE_TIMEOUT_MS } from './sources.js';
import { normalizeMany } from './normalize.js';
import { applyFilters, normalizeEcosystems } from './filter.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const {
    ecosystems = ['npm', 'pypi', 'crates'],
    keyword = '',
    packages = [],
    maxResults = 50,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = input;

const ecos = normalizeEcosystems(ecosystems);
const cap = Math.max(1, Math.min(500, Number(maxResults) || 50));
const reqMs = Math.max(3000, Math.min(30000, Number(requestTimeoutMs) || DEFAULT_REQUEST_TIMEOUT_MS));
const srcMs = Math.max(5000, Math.min(60000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));
const kw = String(keyword || '').trim();
const watch = Array.isArray(packages) ? packages : (packages ? [packages] : []);

log.info(`Fetching official package registries (ecosystems=${ecos.join(',')}, maxResults=${cap}).`);

const fetchResult = await fetchReleases({
    ecosystems: ecos,
    keyword: kw,
    packages: watch,
    perSource: Math.min(100, Math.max(30, cap)),
    requestTimeoutMs: reqMs,
    sourceTimeoutMs: srcMs,
});

if (fetchResult.error) log.warning(`Registry fetch ended early: ${fetchResult.error}`);
log.info(`Registries in ${fetchResult.ms}ms: npm ${fetchResult.npm.length}, PyPI ${fetchResult.pypi.length}, crates ${fetchResult.crates.length} (timedOut=${fetchResult.timedOut}).`);

const normalized = normalizeMany(fetchResult);
const applied = applyFilters(normalized, { keyword: kw, ecosystems: ecos, maxResults: cap });

if (!applied.items.length) {
    throw new Error('Package registries returned no releases for this input. Default (empty) input should never hit this path.');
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
    source: 'npm+pypi+crates',
    sourceUrls: fetchResult.urls,
    fetchMs: fetchResult.ms,
    timedOut: fetchResult.timedOut,
    fetchError: fetchResult.error || null,
    raw: { npm: fetchResult.npm.length, pypi: fetchResult.pypi.length, crates: fetchResult.crates.length },
    afterNormalize: normalized.length,
    matched: applied.matched,
    packagesOutput: pushed,
    truncatedToMaxResults: applied.truncated || chargeLimitHit,
    chargeLimitHit,
    filters: { ecosystems: ecos, keyword: kw || null, packages: watch },
};
await Actor.setValue('OUTPUT', summary);
log.info(`Done. Normalized ${normalized.length}, output ${pushed}.`);
await Actor.exit();
