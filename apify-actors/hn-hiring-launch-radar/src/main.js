import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { fetchLeads, DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_SOURCE_TIMEOUT_MS } from './sources.js';
import { normalizeJobs, normalizeShowMany } from './normalize.js';
import { applyLeadFilters, normalizeMode } from './filter.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const {
    mode = 'both',
    keywords = [],
    remoteOnly = false,
    minPoints = 0,
    maxResults = 50,
    threadId = '',
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = input;

const resolvedMode = normalizeMode(mode);
const cap = Math.max(1, Math.min(2000, Number(maxResults) || 50));
const reqMs = Math.max(3000, Math.min(30000, Number(requestTimeoutMs) || DEFAULT_REQUEST_TIMEOUT_MS));
const srcMs = Math.max(5000, Math.min(60000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));
const minPts = Math.max(0, Number(minPoints) || 0);

log.info(`Fetching official HN Algolia leads (mode=${resolvedMode}, maxResults=${cap}).`);

const showLimit = Math.max(cap, Math.min(200, cap * 2));
const fetchResult = await fetchLeads({
    mode: resolvedMode,
    threadId: String(threadId || '').trim(),
    minPoints: minPts,
    showLimit,
    requestTimeoutMs: reqMs,
    sourceTimeoutMs: srcMs,
});

if (fetchResult.error) log.warning(`HN fetch ended early: ${fetchResult.error}`);
log.info(`HN fetch in ${fetchResult.ms}ms: ${fetchResult.showHits.length} Show HN hits, ${fetchResult.comments.length} hiring comments (timedOut=${fetchResult.timedOut}).`);

const jobs = normalizeJobs(fetchResult.comments, fetchResult.thread || {});
const launches = normalizeShowMany(fetchResult.showHits);
const applied = applyLeadFilters({
    jobs,
    launches,
    filters: { keywords, remoteOnly: Boolean(remoteOnly), minPoints: minPts },
    mode: resolvedMode,
    maxResults: cap,
});

if (!applied.items.length) {
    throw new Error('HN APIs returned no structured leads for this input. Default (empty) input should never hit this path.');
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
    source: 'hn-algolia',
    fetchMs: fetchResult.ms,
    timedOut: fetchResult.timedOut,
    fetchError: fetchResult.error || null,
    thread: fetchResult.thread,
    rawShowHits: fetchResult.showHits.length,
    rawHiringComments: fetchResult.comments.length,
    jobsNormalized: jobs.length,
    launchesNormalized: launches.length,
    matchedJobs: applied.matchedJobs,
    matchedLaunches: applied.matchedLaunches,
    leadsOutput: pushed,
    truncatedToMaxResults: applied.truncated || chargeLimitHit,
    chargeLimitHit,
    filters: {
        keywords: Array.isArray(keywords) ? keywords : (keywords ? [keywords] : []),
        remoteOnly: Boolean(remoteOnly),
        minPoints: minPts || null,
        threadId: String(threadId || '').trim() || null,
    },
};
await Actor.setValue('OUTPUT', summary);
log.info(`Done. Jobs ${jobs.length}, Show HN ${launches.length}, output ${pushed}.`);
await Actor.exit();
