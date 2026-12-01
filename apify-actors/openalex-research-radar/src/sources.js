// Official OpenAlex API (no auth, no key).
// GET https://api.openalex.org/works
// GET https://api.openalex.org/funders
// Docs: https://docs.openalex.org/
// Polite pool: include a mailto in the User-Agent.

export const OPENALEX_WORKS_URL = 'https://api.openalex.org/works';
export const OPENALEX_FUNDERS_URL = 'https://api.openalex.org/funders';
export const UA = 'openalex-research-radar/1.1 (+https://apify.com; official OpenAlex reader; contact@example.com)';
export const DEFAULT_REQUEST_TIMEOUT_MS = 12000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 14000;
export const WORK_SELECT = [
    'id', 'doi', 'display_name', 'publication_year', 'publication_date',
    'cited_by_count', 'authorships', 'open_access', 'funders',
    'primary_location', 'type', 'ids', 'language',
].join(',');
export const FUNDER_SELECT = [
    'id', 'display_name', 'alternate_titles', 'country_code', 'cited_by_count',
    'works_count', 'homepage_url', 'ids', 'description', 'roles', 'summary_stats',
].join(',');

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

export function normalizeSortBy(value, entity = 'works') {
    const s = String(value || '').trim().toLowerCase();
    if (s === 'cited_by_count:desc' || s === 'cited_by_count' || s === 'citations') return 'cited_by_count:desc';
    if (s === 'publication_date:desc' || s === 'publication_date' || s === 'newest' || s === 'date') return 'publication_date:desc';
    if (entity === 'funders') return 'cited_by_count:desc';
    return 'publication_date:desc';
}

export function buildWorksUrl({
    search = '',
    fromYear = 0,
    openAccessOnly = false,
    minCitations = 0,
    sortBy = 'publication_date:desc',
    perPage = 50,
    page = 1,
} = {}) {
    const url = new URL(OPENALEX_WORKS_URL);
    url.searchParams.set('per-page', String(Math.max(1, Math.min(200, Number(perPage) || 50))));
    url.searchParams.set('page', String(Math.max(1, Number(page) || 1)));
    url.searchParams.set('sort', normalizeSortBy(sortBy, 'works'));
    url.searchParams.set('select', WORK_SELECT);
    if (globalThis.__radarContactEmail) url.searchParams.set('mailto', globalThis.__radarContactEmail);
    const q = String(search || '').trim();
    if (q) url.searchParams.set('search', q);
    const filters = [];
    const year = Number(fromYear) || 0;
    if (year >= 1000) filters.push(`from_publication_date:${year}-01-01`);
    if (openAccessOnly) filters.push('is_oa:true');
    const cites = Number(minCitations) || 0;
    if (cites > 0) filters.push(`cited_by_count:>${cites - 1}`);
    if (filters.length) url.searchParams.set('filter', filters.join(','));
    return url.toString();
}

export function buildFundersUrl({
    search = '',
    sortBy = 'cited_by_count:desc',
    perPage = 50,
    page = 1,
} = {}) {
    const url = new URL(OPENALEX_FUNDERS_URL);
    url.searchParams.set('per-page', String(Math.max(1, Math.min(200, Number(perPage) || 50))));
    url.searchParams.set('page', String(Math.max(1, Number(page) || 1)));
    const sort = normalizeSortBy(sortBy, 'funders');
    url.searchParams.set('sort', sort === 'publication_date:desc' ? 'cited_by_count:desc' : sort);
    url.searchParams.set('select', FUNDER_SELECT);
    if (globalThis.__radarContactEmail) url.searchParams.set('mailto', globalThis.__radarContactEmail);
    const q = String(search || '').trim();
    if (q) url.searchParams.set('search', q);
    return url.toString();
}

export async function fetchOpenAlex({
    entity = 'works',
    search = '',
    fromYear = 0,
    openAccessOnly = false,
    minCitations = 0,
    sortBy = 'publication_date:desc',
    perPage = 50,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = {}) {
    const started = Date.now();
    const outer = AbortSignal.timeout(sourceTimeoutMs);
    const kind = String(entity || 'works').toLowerCase() === 'funders' ? 'funders' : 'works';
    const url = kind === 'funders'
        ? buildFundersUrl({ search, sortBy, perPage })
        : buildWorksUrl({ search, fromYear, openAccessOnly, minCitations, sortBy, perPage });
    try {
        const payload = await getJson(url, { timeoutMs: requestTimeoutMs, signal: outer });
        return {
            entity: kind,
            url,
            results: Array.isArray(payload?.results) ? payload.results : [],
            meta: payload?.meta || {},
            ms: Date.now() - started,
            timedOut: false,
            error: null,
        };
    } catch (err) {
        const timedOut = Boolean(err.timedOut) || err?.name === 'TimeoutError' || err?.name === 'AbortError' || /timeout|aborted/i.test(err?.message || '');
        if (timedOut || !err.message) throw err;
        throw err;
    }
}
