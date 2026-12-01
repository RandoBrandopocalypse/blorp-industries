// Official Hacker News Algolia API (no auth, no key).
// GET https://hn.algolia.com/api/v1/search_by_date
// GET https://hn.algolia.com/api/v1/items/<id>
// Docs: https://hn.algolia.com/api

export const HN_SEARCH_URL = 'https://hn.algolia.com/api/v1/search_by_date';
export const HN_ITEM_URL = 'https://hn.algolia.com/api/v1/items';
export const UA = 'hn-hiring-launch-radar/1.1 (+https://apify.com; official HN Algolia reader)';
export const DEFAULT_REQUEST_TIMEOUT_MS = 10000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 12000;
export const HIRING_TITLE_RE = /^Ask HN:\s*Who is hiring\?/i;
export const WANTS_HIRED_RE = /who wants to be hired/i;

function combineSignals(signals) {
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

export function buildShowHnUrl({ hitsPerPage = 50, page = 0, query = '', minPoints = 0 } = {}) {
    const url = new URL(HN_SEARCH_URL);
    url.searchParams.set('tags', 'show_hn');
    url.searchParams.set('hitsPerPage', String(Math.max(1, Math.min(1000, Number(hitsPerPage) || 50))));
    url.searchParams.set('page', String(Math.max(0, Number(page) || 0)));
    const q = String(query || '').trim();
    if (q) url.searchParams.set('query', q);
    const min = Number(minPoints) || 0;
    if (min > 0) url.searchParams.set('numericFilters', `points>=${min}`);
    return url.toString();
}

export function buildHiringThreadsUrl({ hitsPerPage = 20 } = {}) {
    const url = new URL(HN_SEARCH_URL);
    url.searchParams.set('tags', 'story,author_whoishiring');
    url.searchParams.set('hitsPerPage', String(Math.max(1, Math.min(50, Number(hitsPerPage) || 20))));
    url.searchParams.set('query', 'Who is hiring');
    return url.toString();
}

export function itemUrl(id) {
    return `${HN_ITEM_URL}/${encodeURIComponent(String(id))}`;
}

export function isHiringThreadTitle(title) {
    const t = String(title || '');
    return HIRING_TITLE_RE.test(t) && !WANTS_HIRED_RE.test(t);
}

export function pickLatestHiringThread(hits = []) {
    const matches = (hits || []).filter((h) => isHiringThreadTitle(h?.title) && (h.objectID || h.id));
    return matches[0] || null;
}

export async function fetchShowHn({
    hitsPerPage = 50,
    query = '',
    minPoints = 0,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    signal,
} = {}) {
    const url = buildShowHnUrl({ hitsPerPage, query, minPoints });
    const payload = await getJson(url, { timeoutMs: requestTimeoutMs, signal });
    return {
        hits: Array.isArray(payload?.hits) ? payload.hits : [],
        nbHits: payload?.nbHits ?? 0,
        url,
    };
}

export async function discoverHiringThread({
    threadId = '',
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    signal,
} = {}) {
    if (threadId) {
        return { objectID: String(threadId), title: '', id: String(threadId), forced: true };
    }
    const url = buildHiringThreadsUrl();
    const payload = await getJson(url, { timeoutMs: requestTimeoutMs, signal });
    const hits = Array.isArray(payload?.hits) ? payload.hits : [];
    const thread = pickLatestHiringThread(hits);
    if (!thread) {
        const err = new Error('Could not find a latest "Ask HN: Who is hiring?" thread on the official HN API.');
        err.fatal = true;
        throw err;
    }
    return thread;
}

export async function fetchHiringThread({
    threadId = '',
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    signal,
} = {}) {
    const thread = await discoverHiringThread({ threadId, requestTimeoutMs, signal });
    const id = thread.objectID || thread.id;
    const payload = await getJson(itemUrl(id), { timeoutMs: requestTimeoutMs, signal });
    return {
        thread: {
            id: String(payload?.id || id),
            title: payload?.title || thread.title || '',
            author: payload?.author || thread.author || 'whoishiring',
            createdAt: payload?.created_at || thread.created_at || null,
            points: payload?.points ?? thread.points ?? null,
            hnUrl: `https://news.ycombinator.com/item?id=${payload?.id || id}`,
        },
        comments: Array.isArray(payload?.children) ? payload.children : [],
    };
}

export async function fetchLeads({
    mode = 'both',
    threadId = '',
    query = '',
    minPoints = 0,
    showLimit = 50,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = {}) {
    const started = Date.now();
    const outer = AbortSignal.timeout(sourceTimeoutMs);
    const wantShow = mode === 'show_hn' || mode === 'both';
    const wantJobs = mode === 'who_is_hiring' || mode === 'both';
    const out = {
        showHits: [],
        thread: null,
        comments: [],
        ms: 0,
        timedOut: false,
        error: null,
        mode,
    };
    try {
        const jobs = [];
        if (wantShow) {
            jobs.push(fetchShowHn({
                hitsPerPage: showLimit,
                query,
                minPoints,
                requestTimeoutMs,
                signal: outer,
            }).then((r) => { out.showHits = r.hits; }));
        }
        if (wantJobs) {
            jobs.push(fetchHiringThread({
                threadId,
                requestTimeoutMs,
                signal: outer,
            }).then((r) => { out.thread = r.thread; out.comments = r.comments; }));
        }
        await Promise.all(jobs);
    } catch (err) {
        out.timedOut = Boolean(err.timedOut) || err?.name === 'TimeoutError' || err?.name === 'AbortError' || /timeout|aborted/i.test(err?.message || '');
        out.error = err.message;
        if (!out.showHits.length && !out.comments.length) throw err;
    }
    out.ms = Date.now() - started;
    return out;
}
