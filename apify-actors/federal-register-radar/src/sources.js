// Official Federal Register API (no auth, no key).
// GET https://www.federalregister.gov/api/v1/documents.json
// Docs: https://www.federalregister.gov/developers/documentation/api/v1

export const FR_DOCUMENTS_URL = 'https://www.federalregister.gov/api/v1/documents.json';
export const UA = 'federal-register-radar/1.1 (+https://apify.com; official Federal Register API reader)';
export const DEFAULT_REQUEST_TIMEOUT_MS = 12000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 14000;
export const DOCUMENT_TYPE_CODES = ['RULE', 'PRORULE', 'NOTICE', 'PRESDOCU'];
export const FIELDS = [
    'document_number',
    'title',
    'type',
    'agencies',
    'publication_date',
    'abstract',
    'significant',
    'pdf_url',
    'html_url',
    'citation',
    'agency_names',
    'action',
    'subtype',
];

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

export function startDateFromDaysBack(daysBack, now = new Date()) {
    const d = Number(daysBack);
    if (!Number.isFinite(d) || d <= 0) return null;
    const dt = new Date(now.getTime());
    dt.setHours(0, 0, 0, 0);
    dt.setDate(dt.getDate() - Math.floor(d));
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function looksLikeAgencySlug(value) {
    const s = String(value || '').trim();
    return /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(s);
}

export function buildDocumentsUrl({
    page = 1,
    perPage = 50,
    keyword = '',
    documentTypes = [],
    agencySlug = '',
    startDate = '',
    significantOnly = false,
} = {}) {
    const url = new URL(FR_DOCUMENTS_URL);
    url.searchParams.set('order', 'newest');
    url.searchParams.set('per_page', String(Math.max(1, Math.min(1000, Number(perPage) || 50))));
    url.searchParams.set('page', String(Math.max(1, Number(page) || 1)));
    for (const f of FIELDS) url.searchParams.append('fields[]', f);
    const q = String(keyword || '').trim();
    if (q) url.searchParams.set('conditions[term]', q);
    for (const t of documentTypes || []) {
        if (t) url.searchParams.append('conditions[type][]', t);
    }
    if (agencySlug) url.searchParams.append('conditions[agencies][]', agencySlug);
    if (startDate) url.searchParams.set('conditions[publication_date][gte]', startDate);
    if (significantOnly) url.searchParams.set('conditions[significant]', '1');
    return url.toString();
}

export async function fetchFederalRegister({
    keyword = '',
    documentTypes = [],
    agencySlug = '',
    startDate = '',
    significantOnly = false,
    maxRecords = 50,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = {}) {
    const started = Date.now();
    const outer = AbortSignal.timeout(sourceTimeoutMs);
    const documents = [];
    let pages = 0;
    let timedOut = false;
    let error = null;
    let totalCount = null;
    const cap = Math.max(1, Math.min(1000, Number(maxRecords) || 50));
    const perPage = Math.min(1000, Math.max(cap, 20));
    let page = 1;

    try {
        while (documents.length < cap && pages < 5) {
            const url = buildDocumentsUrl({
                page,
                perPage,
                keyword,
                documentTypes,
                agencySlug,
                startDate,
                significantOnly,
            });
            const payload = await getJson(url, { timeoutMs: requestTimeoutMs, signal: outer, retries: 2 });
            pages++;
            if (totalCount == null) totalCount = payload?.count ?? null;
            const batch = Array.isArray(payload?.results) ? payload.results : [];
            documents.push(...batch);
            if (!batch.length) break;
            if (documents.length >= cap) break;
            if (!payload?.next_page_url) break;
            page++;
        }
    } catch (err) {
        timedOut = Boolean(err.timedOut) || err?.name === 'TimeoutError' || err?.name === 'AbortError' || /timeout|aborted/i.test(err?.message || '');
        error = err.message;
        if (!documents.length) throw err;
    }

    return {
        documents: documents.slice(0, cap),
        fetched: Math.min(documents.length, cap),
        rawFetched: documents.length,
        pages,
        totalCount,
        ms: Date.now() - started,
        timedOut,
        truncated: documents.length > cap,
        error,
        source: 'federal-register',
        url: FR_DOCUMENTS_URL,
        startDate: startDate || null,
    };
}
