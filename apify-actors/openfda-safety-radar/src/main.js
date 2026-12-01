/**
 * openFDA Safety Radar
 * Official openFDA enforcement APIs — no API key, no HTML scraping.
 */
import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { pathToFileURL } from 'node:url';

export const ENDPOINTS = Object.freeze({
    food: 'https://api.fda.gov/food/enforcement.json',
    drug: 'https://api.fda.gov/drug/enforcement.json',
    device: 'https://api.fda.gov/device/enforcement.json',
});
export const VALID_CATEGORIES = Object.freeze(['food', 'drug', 'device', 'all']);
export const VALID_CLASSIFICATIONS = Object.freeze(['Class I', 'Class II', 'Class III']);
export const UA = 'openfda-safety-radar/1.1 (+https://apify.com; openFDA public API reader)';

export const DEFAULT_REQUEST_TIMEOUT_MS = 10000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 20000;
export const DEFAULT_MAX_RESULTS = 50;
export const DEFAULT_CATEGORY = 'all';
export const MAX_LIMIT = 1000;

export const USPS_STATES = Object.freeze({
    ALABAMA: 'AL', ALASKA: 'AK', ARIZONA: 'AZ', ARKANSAS: 'AR', CALIFORNIA: 'CA',
    COLORADO: 'CO', CONNECTICUT: 'CT', DELAWARE: 'DE', FLORIDA: 'FL', GEORGIA: 'GA',
    HAWAII: 'HI', IDAHO: 'ID', ILLINOIS: 'IL', INDIANA: 'IN', IOWA: 'IA',
    KANSAS: 'KS', KENTUCKY: 'KY', LOUISIANA: 'LA', MAINE: 'ME', MARYLAND: 'MD',
    MASSACHUSETTS: 'MA', MICHIGAN: 'MI', MINNESOTA: 'MN', MISSISSIPPI: 'MS',
    MISSOURI: 'MO', MONTANA: 'MT', NEBRASKA: 'NE', NEVADA: 'NV', 'NEW HAMPSHIRE': 'NH',
    'NEW JERSEY': 'NJ', 'NEW MEXICO': 'NM', 'NEW YORK': 'NY', 'NORTH CAROLINA': 'NC',
    'NORTH DAKOTA': 'ND', OHIO: 'OH', OKLAHOMA: 'OK', OREGON: 'OR', PENNSYLVANIA: 'PA',
    'RHODE ISLAND': 'RI', 'SOUTH CAROLINA': 'SC', 'SOUTH DAKOTA': 'SD', TENNESSEE: 'TN',
    TEXAS: 'TX', UTAH: 'UT', VERMONT: 'VT', VIRGINIA: 'VA', WASHINGTON: 'WA',
    'WEST VIRGINIA': 'WV', WISCONSIN: 'WI', WYOMING: 'WY',
    'DISTRICT OF COLUMBIA': 'DC', 'WASHINGTON DC': 'DC', 'WASHINGTON D.C.': 'DC', 'D.C.': 'DC',
    'PUERTO RICO': 'PR', GUAM: 'GU',
});

export function clampInt(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function parseCategory(raw) {
    const s = String(raw ?? DEFAULT_CATEGORY).trim().toLowerCase();
    if (s === 'drugs') return 'drug';
    if (s === 'devices') return 'device';
    if (s === 'foods') return 'food';
    return VALID_CATEGORIES.includes(s) ? s : DEFAULT_CATEGORY;
}

export function parseClassification(raw) {
    if (raw == null || raw === '') return '';
    const s = String(raw).trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    const compact = s.replace(/\s+/g, '');
    if (s === 'class i' || s === 'i' || s === '1' || compact === 'class1' || compact === 'classi') return 'Class I';
    if (s === 'class ii' || s === 'ii' || s === '2' || compact === 'class2' || compact === 'classii') return 'Class II';
    if (s === 'class iii' || s === 'iii' || s === '3' || compact === 'class3' || compact === 'classiii') return 'Class III';
    return VALID_CLASSIFICATIONS.includes(String(raw).trim()) ? String(raw).trim() : '';
}

export function normalizeState(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
    const mapped = USPS_STATES[s.toUpperCase()];
    return mapped || s.toUpperCase();
}

export function normalizeDate(value) {
    if (value == null) return '';
    const s = String(value).trim();
    if (!s) return '';
    const ymd = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (ymd) return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    return s;
}

export function escapeLucene(value) {
    const specials = new Set(['+', '-', '!', '(', ')', '{', '}', '[', ']', '^', '"', '~', '*', '?', ':', '\\', '/']);
    let out = '';
    const s = String(value || '');
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        const next = s[i + 1];
        if (ch === '&' && next === '&') { out += '\\&&'; i++; continue; }
        if (ch === '|' && next === '|') { out += '\\||'; i++; continue; }
        out += specials.has(ch) ? `\\${ch}` : ch;
    }
    return out;
}

export function applyDefaults(input = {}) {
    return {
        category: parseCategory(input.category),
        keyword: String(input.keyword ?? '').trim(),
        classification: parseClassification(input.classification),
        state: normalizeState(input.state),
        status: String(input.status ?? '').trim(),
        maxResults: clampInt(input.maxResults, DEFAULT_MAX_RESULTS, 1, 1000),
        requestTimeoutMs: clampInt(input.requestTimeoutMs, DEFAULT_REQUEST_TIMEOUT_MS, 3000, 30000),
        sourceTimeoutMs: clampInt(input.sourceTimeoutMs, DEFAULT_SOURCE_TIMEOUT_MS, 5000, 120000),
    };
}

export function categoriesToFetch(category) {
    const c = parseCategory(category);
    return c === 'all' ? ['food', 'drug', 'device'] : [c];
}

export function buildSearchQuery({ keyword = '', classification = '', state = '', status = '' } = {}) {
    const parts = [];
    const kw = String(keyword || '').trim();
    if (kw) {
        const escaped = escapeLucene(kw);
        const quoted = /\s/.test(kw) ? `"${escaped}"` : escaped;
        parts.push(`(${quoted})`);
    }
    const cls = parseClassification(classification);
    if (cls) parts.push(`classification.exact:"${cls}"`);
    const st = normalizeState(state);
    if (st) parts.push(`state.exact:${st}`);
    const stat = String(status || '').trim();
    if (stat) {
        const escaped = escapeLucene(stat);
        parts.push(/\s/.test(stat) ? `status.exact:"${escaped}"` : `status.exact:${escaped}`);
    }
    return parts.join(' AND ');
}

export function buildSearchUrl(category, opts = {}) {
    const cat = parseCategory(category);
    if (cat === 'all') throw new Error('buildSearchUrl expects a single endpoint category, not "all"');
    const url = new URL(ENDPOINTS[cat]);
    const search = buildSearchQuery(opts);
    if (search) url.searchParams.set('search', search);
    url.searchParams.set('sort', 'report_date:desc');
    url.searchParams.set('limit', String(clampInt(opts.limit, 50, 1, MAX_LIMIT)));
    const skip = Math.max(0, Number(opts.skip) || 0);
    if (skip) url.searchParams.set('skip', String(skip));
    return url.toString();
}

export function inferCategory(productType, fallback) {
    const t = String(productType || '').trim().toLowerCase();
    if (t.startsWith('food')) return 'food';
    if (t.startsWith('drug')) return 'drug';
    if (t.startsWith('device')) return 'device';
    return fallback || '';
}

export function normalizeRecall(rec = {}, category = '') {
    const cat = inferCategory(rec.product_type, category);
    return {
        recallNumber: String(rec.recall_number || '').trim(),
        category: cat,
        classification: String(rec.classification || '').trim(),
        status: String(rec.status || '').trim(),
        recallingFirm: String(rec.recalling_firm || '').trim(),
        productDescription: String(rec.product_description || '').trim(),
        reasonForRecall: String(rec.reason_for_recall || '').trim(),
        distributionPattern: String(rec.distribution_pattern || '').trim(),
        city: String(rec.city || '').trim(),
        state: String(rec.state || '').trim(),
        country: String(rec.country || '').trim(),
        reportDate: normalizeDate(rec.report_date),
        recallInitiationDate: normalizeDate(rec.recall_initiation_date),
        eventId: String(rec.event_id || '').trim(),
        productType: String(rec.product_type || '').trim(),
        productQuantity: String(rec.product_quantity || '').trim(),
        voluntaryMandated: String(rec.voluntary_mandated || '').trim(),
        source: 'openfda',
    };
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
            if (res.status === 404) {
                // openFDA returns 404 when a search matches zero records.
                try {
                    const body = await res.json();
                    if (body?.error || body?.meta) {
                        return { meta: { results: { total: 0, skip: 0, limit: 0 } }, results: [], empty: true };
                    }
                } catch {
                    // fall through
                }
            }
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

export function mergeRecalls(groups, cap) {
    const all = [];
    for (const g of groups) {
        for (const rec of g.records || []) all.push(rec);
    }
    all.sort((a, b) => String(b.reportDate || '').localeCompare(String(a.reportDate || ''))
        || String(b.recallNumber || '').localeCompare(String(a.recallNumber || '')));
    const seen = new Set();
    const out = [];
    for (const rec of all) {
        const key = rec.recallNumber || `${rec.category}:${rec.eventId}:${rec.productDescription.slice(0, 80)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(rec);
        if (out.length >= cap) break;
    }
    return out;
}

export async function fetchRecalls(opts = {}) {
    const {
        category = DEFAULT_CATEGORY,
        keyword = '',
        classification = '',
        state = '',
        status = '',
        maxResults = DEFAULT_MAX_RESULTS,
        requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
        sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
        signal: externalSignal,
    } = opts;

    const cap = clampInt(maxResults, DEFAULT_MAX_RESULTS, 1, 1000);
    const cats = categoriesToFetch(category);
    const sourceCtl = new AbortController();
    const timer = setTimeout(() => {
        const err = new Error(`openFDA search timeout after ${sourceTimeoutMs}ms`);
        err.timedOut = true;
        sourceCtl.abort(err);
    }, Math.max(1000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));

    const signal = combineSignals([externalSignal, sourceCtl.signal]);
    const started = Date.now();
    let timedOut = false;
    let error = null;
    const groups = [];

    try {
        const results = await mapWithConcurrency(cats, 3, async (cat) => {
            const url = buildSearchUrl(cat, {
                keyword, classification, state, status, limit: cap, skip: 0,
            });
            const data = await getJson(url, { timeoutMs: requestTimeoutMs, signal, retries: 2 });
            const batch = Array.isArray(data?.results) ? data.results : [];
            const total = Number(data?.meta?.results?.total);
            return {
                category: cat,
                total: Number.isFinite(total) ? total : batch.length,
                records: batch.map((r) => normalizeRecall(r, cat)),
            };
        });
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

    const records = mergeRecalls(groups, cap);
    const hitCount = groups.reduce((sum, g) => sum + (Number(g.total) || 0), 0);
    const truncated = groups.some((g) => (g.total || 0) > cap) || groups.reduce((n, g) => n + (g.records?.length || 0), 0) > cap;

    return {
        source: 'openfda',
        records,
        categories: cats,
        pages: groups.length,
        fetched: records.length,
        hitCount,
        perCategory: groups.map((g) => ({ category: g.category, total: g.total, fetched: g.records?.length || 0 })),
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
        `Searching openFDA (category=${input.category}, keyword=${input.keyword || '(any)'}, classification=${input.classification || '(any)'}, state=${input.state || '(any)'}, status=${input.status || '(any)'}, maxResults=${input.maxResults}).`,
    );

    const result = await fetchRecalls(input);
    if (result.error) log.warning(`Search ended early: ${result.error}`);
    log.info(
        `openFDA returned ${result.fetched} records from ${result.categories.join(', ')}, hitCount=${result.hitCount}, ${result.ms}ms (timedOut=${result.timedOut}, truncated=${result.truncated}).`,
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
        category: input.category,
        keyword: input.keyword || null,
        classification: input.classification || null,
        state: input.state || null,
        status: input.status || null,
        hitCount: result.hitCount,
        perCategory: result.perCategory,
        pages: result.pages,
        fetchMs: result.ms,
        timedOut: result.timedOut,
        truncated: result.truncated,
        fetchError: result.error || null,
        recallsOutput: pushed,
        chargeLimitHit,
        source: result.source,
    };
    await Actor.setValue('OUTPUT', summary);
    log.info(`Done. Output ${pushed} recall ${pushed === 1 ? 'record' : 'records'}.`);
    await Actor.exit();
    return summary;
}

if (isMainModule()) {
    await run();
}
