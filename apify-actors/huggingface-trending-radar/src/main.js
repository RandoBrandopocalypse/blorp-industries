/**
 * Hugging Face Trending Radar
 * Official Hugging Face Hub API — no API key, no HTML scraping.
 */
import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { pathToFileURL } from 'node:url';

export const ENDPOINTS = Object.freeze({
    models: 'https://huggingface.co/api/models',
    datasets: 'https://huggingface.co/api/datasets',
    spaces: 'https://huggingface.co/api/spaces',
});
export const VALID_RESOURCE_TYPES = Object.freeze(['models', 'datasets', 'spaces', 'all']);
export const VALID_SORTS = Object.freeze(['trending', 'downloads', 'likes', 'lastModified']);
export const DEFAULT_RESOURCE_TYPE = 'models';
export const DEFAULT_SORT = 'trending';
export const UA = 'huggingface-trending-radar/1.1 (+https://apify.com; Hugging Face Hub public API reader)';

export const DEFAULT_REQUEST_TIMEOUT_MS = 10000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 20000;
export const DEFAULT_MAX_RESULTS = 50;
export const PAGE_LIMIT = 100;

export const SORT_MAP = Object.freeze({
    trending: { sort: 'trendingScore', direction: '-1' },
    downloads: { sort: 'downloads', direction: '-1' },
    likes: { sort: 'likes', direction: '-1' },
    lastModified: { sort: 'lastModified', direction: '-1' },
});

export function clampInt(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function parseResourceType(raw) {
    const s = String(raw ?? DEFAULT_RESOURCE_TYPE).trim().toLowerCase();
    if (s === 'model') return 'models';
    if (s === 'dataset') return 'datasets';
    if (s === 'space') return 'spaces';
    return VALID_RESOURCE_TYPES.includes(s) ? s : DEFAULT_RESOURCE_TYPE;
}

export function parseSortBy(raw) {
    const s = String(raw ?? DEFAULT_SORT).trim();
    if (s === 'trendingScore') return 'trending';
    if (VALID_SORTS.includes(s)) return s;
    return DEFAULT_SORT;
}

export function resourceTypesToFetch(resourceType) {
    const t = parseResourceType(resourceType);
    return t === 'all' ? ['models', 'datasets', 'spaces'] : [t];
}

export function applyDefaults(input = {}) {
    return {
        resourceType: parseResourceType(input.resourceType),
        search: String(input.search ?? '').trim(),
        pipelineTag: String(input.pipelineTag ?? input.pipeline_tag ?? '').trim(),
        sortBy: parseSortBy(input.sortBy),
        maxResults: clampInt(input.maxResults, DEFAULT_MAX_RESULTS, 1, 1000),
        requestTimeoutMs: clampInt(input.requestTimeoutMs, DEFAULT_REQUEST_TIMEOUT_MS, 3000, 30000),
        sourceTimeoutMs: clampInt(input.sourceTimeoutMs, DEFAULT_SOURCE_TIMEOUT_MS, 5000, 120000),
    };
}

export function licenseFromTags(tags) {
    const list = Array.isArray(tags) ? tags : [];
    const found = list.find((t) => String(t).toLowerCase().startsWith('license:'));
    return found ? String(found).slice('license:'.length) : '';
}

export function authorFromId(id) {
    const s = String(id || '').trim();
    if (!s.includes('/')) return s || '';
    return s.split('/')[0];
}

export function buildHubUrl(id, resourceType) {
    const clean = String(id || '').trim();
    if (!clean) return '';
    if (resourceType === 'datasets') return `https://huggingface.co/datasets/${clean}`;
    if (resourceType === 'spaces') return `https://huggingface.co/spaces/${clean}`;
    return `https://huggingface.co/${clean}`;
}

export function buildSearchUrl(resourceType, opts = {}) {
    const type = parseResourceType(resourceType);
    if (type === 'all') throw new Error('buildSearchUrl expects a single resource type, not "all"');
    const url = new URL(ENDPOINTS[type]);
    const sortBy = parseSortBy(opts.sortBy);
    const mapped = SORT_MAP[sortBy] || SORT_MAP.trending;
    url.searchParams.set('sort', mapped.sort);
    url.searchParams.set('direction', mapped.direction);
    url.searchParams.set('limit', String(clampInt(opts.limit, 50, 1, PAGE_LIMIT)));
    const skip = Math.max(0, Number(opts.skip) || 0);
    if (skip) url.searchParams.set('skip', String(skip));
    const search = String(opts.search || '').trim();
    if (search) url.searchParams.set('search', search);
    const pipelineTag = String(opts.pipelineTag || '').trim();
    if (pipelineTag) url.searchParams.set('pipeline_tag', pipelineTag);
    return url.toString();
}

export function normalizeItem(raw = {}, resourceType = 'models') {
    const id = String(raw.id || raw.modelId || '').trim();
    const tags = Array.isArray(raw.tags) ? raw.tags.map((t) => String(t)) : [];
    const downloads = raw.downloads;
    const likes = raw.likes;
    const trendingScore = raw.trendingScore;
    return {
        id,
        author: String(raw.author || authorFromId(id)).trim(),
        resourceType,
        pipelineTag: String(raw.pipeline_tag || raw.pipelineTag || '').trim(),
        likes: Number.isFinite(Number(likes)) ? Number(likes) : null,
        downloads: Number.isFinite(Number(downloads)) ? Number(downloads) : null,
        trendingScore: Number.isFinite(Number(trendingScore)) ? Number(trendingScore) : null,
        license: licenseFromTags(tags),
        tags,
        lastModified: String(raw.lastModified || raw.createdAt || '').trim(),
        createdAt: String(raw.createdAt || '').trim(),
        libraryName: String(raw.library_name || raw.sdk || '').trim(),
        url: buildHubUrl(id, resourceType),
        source: 'huggingface',
    };
}

export function sortKey(rec, sortBy) {
    const s = parseSortBy(sortBy);
    if (s === 'downloads') return rec.downloads || 0;
    if (s === 'likes') return rec.likes || 0;
    if (s === 'lastModified') return rec.lastModified || rec.createdAt || '';
    return rec.trendingScore || rec.likes || 0;
}

export function mergeItems(groups, sortBy, cap) {
    const all = [];
    for (const g of groups) all.push(...(g.records || []));
    const s = parseSortBy(sortBy);
    all.sort((a, b) => {
        const ka = sortKey(a, s);
        const kb = sortKey(b, s);
        if (typeof kb === 'number' && typeof ka === 'number') return kb - ka;
        return String(kb).localeCompare(String(ka));
    });
    const seen = new Set();
    const out = [];
    for (const rec of all) {
        const key = `${rec.resourceType}:${rec.id}`;
        if (!rec.id || seen.has(key)) continue;
        seen.add(key);
        out.push(rec);
        if (out.length >= cap) break;
    }
    return out;
}

export function combineSignals(signals) {
    const live = signals.filter(Boolean);
    if (live.length === 0) return undefined;
    if (live.length === 1) return live[0];
    if (typeof AbortSignal.any === 'function') return AbortSignal.any(live);
    const ctl = new AbortController();
    for (const s of live) {
        if (s.aborted) {
            ctl.abort(s.reason);
            break;
        }
        s.addEventListener('abort', () => ctl.abort(s.reason), { once: true });
    }
    return ctl.signal;
}

export async function getJson(url, { retries = 2, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, signal } = {}) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
        const perReq = AbortSignal.timeout(timeoutMs);
        const combined = combineSignals([signal, perReq]);
        try {
            const res = await fetch(url, {
                method: 'GET',
                headers: { 'User-Agent': UA, Accept: 'application/json' },
                signal: combined,
            });
            if (res.status === 429 || res.status >= 500) {
                const err = new Error(`HTTP ${res.status} from ${url}`);
                const ra = Number(res.headers.get('retry-after'));
                err.waitMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra, 15) * 1000 : 0;
                err.transient = true;
                throw err;
            }
            if (!res.ok) {
                const err = new Error(`HTTP ${res.status} from ${url}`);
                err.fatal = true;
                throw err;
            }
            return await res.json();
        } catch (err) {
            lastErr = err;
            const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError' || /timeout|aborted/i.test(err?.message || '');
            if (signal?.aborted) {
                const e = new Error(`Source timeout or abort: ${signal.reason?.message || err.message}`);
                e.timedOut = true;
                throw e;
            }
            if (err.fatal) throw err;
            const backoff = err.waitMs || Math.min(8000, 800 * 2 ** attempt) + Math.floor(Math.random() * 250);
            if (attempt < retries && (err.transient || timedOut)) {
                await new Promise((r) => setTimeout(r, backoff));
                continue;
            }
            if (timedOut) err.timedOut = true;
            throw err;
        }
    }
    throw lastErr;
}

export async function mapWithConcurrency(items, limit, fn) {
    const out = new Array(items.length);
    let i = 0;
    const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
        while (i < items.length) {
            const idx = i++;
            out[idx] = await fn(items[idx], idx);
        }
    });
    await Promise.all(workers);
    return out;
}

export async function fetchType(type, input, signal) {
    const records = [];
    let skip = 0;
    let pages = 0;
    while (records.length < input.maxResults && pages < 15) {
        const limit = Math.min(PAGE_LIMIT, input.maxResults - records.length);
        const url = buildSearchUrl(type, {
            search: input.search,
            pipelineTag: input.pipelineTag,
            sortBy: input.sortBy,
            limit,
            skip,
        });
        const data = await getJson(url, { timeoutMs: input.requestTimeoutMs, signal, retries: 2 });
        const batch = Array.isArray(data) ? data : [];
        pages++;
        for (const raw of batch) {
            if (raw && raw.private) continue;
            const rec = normalizeItem(raw, type);
            if (!rec.id) continue;
            records.push(rec);
            if (records.length >= input.maxResults) break;
        }
        if (!batch.length || batch.length < limit) break;
        skip += batch.length;
    }
    return { resourceType: type, records, pages };
}

export async function fetchHub(opts = {}) {
    const input = applyDefaults(opts);
    const types = resourceTypesToFetch(input.resourceType);
    const sourceCtl = new AbortController();
    const timer = setTimeout(() => {
        const err = new Error(`Hugging Face Hub timeout after ${input.sourceTimeoutMs}ms`);
        err.timedOut = true;
        sourceCtl.abort(err);
    }, Math.max(1000, Number(input.sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));

    const signal = combineSignals([opts.signal, sourceCtl.signal]);
    const started = Date.now();
    let timedOut = false;
    let error = null;
    const groups = [];

    try {
        const results = await mapWithConcurrency(types, 3, (type) => fetchType(type, input, signal));
        groups.push(...results);
    } catch (err) {
        timedOut = Boolean(err.timedOut) || sourceCtl.signal.aborted;
        error = err.message;
        if (!timedOut && !groups.some((g) => g.records?.length)) {
            clearTimeout(timer);
            throw err;
        }
    } finally {
        clearTimeout(timer);
    }

    const records = mergeItems(groups, input.sortBy, input.maxResults);
    const truncated = groups.some((g) => (g.records || []).length >= input.maxResults) || groups.reduce((n, g) => n + (g.records || []).length, 0) > input.maxResults;

    return {
        source: 'huggingface',
        records,
        resourceTypes: types,
        pages: groups.reduce((n, g) => n + (g.pages || 0), 0),
        fetched: records.length,
        perType: groups.map((g) => ({ resourceType: g.resourceType, fetched: g.records?.length || 0, pages: g.pages || 0 })),
        timedOut,
        truncated,
        error,
        ms: Date.now() - started,
    };
}

function isMainModule() {
    const entry = process.argv[1];
    if (!entry) return false;
    try {
        return import.meta.url === pathToFileURL(entry).href;
    } catch {
        return false;
    }
}

export async function run(rawInput) {
    await Actor.init();
    const input = applyDefaults(rawInput ?? (await Actor.getInput()) ?? {});
    log.info(
        `Searching Hugging Face Hub (resourceType=${input.resourceType}, search=${input.search || '(none)'}, pipelineTag=${input.pipelineTag || '(any)'}, sortBy=${input.sortBy}, maxResults=${input.maxResults}).`,
    );

    const result = await fetchHub(input);
    if (result.error) log.warning(`Search ended early: ${result.error}`);
    log.info(
        `Hugging Face returned ${result.fetched} records from ${result.resourceTypes.join(', ')} in ${result.pages} page(s), ${result.ms}ms (timedOut=${result.timedOut}, truncated=${result.truncated}).`,
    );

    let pushed = 0;
    let chargeLimitHit = false;
    for (const rec of result.records) {
        const res = await Actor.pushData(rec);
        pushed++;
        if (res && res.eventChargeLimitReached) {
            chargeLimitHit = true;
            log.info('Your max-charge limit for this run was reached; stopping.');
            break;
        }
    }

    const summary = {
        finishedAt: new Date().toISOString(),
        resourceType: input.resourceType,
        search: input.search || null,
        pipelineTag: input.pipelineTag || null,
        sortBy: input.sortBy,
        perType: result.perType,
        pages: result.pages,
        fetchMs: result.ms,
        timedOut: result.timedOut,
        truncated: result.truncated,
        fetchError: result.error || null,
        itemsOutput: pushed,
        chargeLimitHit,
        source: result.source,
    };
    await Actor.setValue('OUTPUT', summary);
    log.info(`Done. Output ${pushed} Hub ${pushed === 1 ? 'item' : 'items'}.`);
    await Actor.exit();
    return summary;
}

if (isMainModule()) {
    await run();
}
