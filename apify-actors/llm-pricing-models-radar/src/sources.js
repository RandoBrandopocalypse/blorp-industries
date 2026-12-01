// Official OpenRouter models API (no auth, no key).
// GET https://openrouter.ai/api/v1/models
// Docs: https://openrouter.ai/docs/api-reference/models/get-models

export const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
export const UA = 'llm-pricing-models-radar/1.1 (+https://apify.com; official OpenRouter models reader)';
export const DEFAULT_REQUEST_TIMEOUT_MS = 12000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 14000;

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

function nextPageUrl(payload, currentUrl) {
    const links = payload?.links;
    if (!links) return null;
    if (typeof links === 'string' && /^https?:\/\//i.test(links)) return links;
    const cand = links.next || links.next_url || links.href || null;
    if (typeof cand === 'string' && cand.trim()) {
        try {
            return new URL(cand, currentUrl).toString();
        } catch {
            return null;
        }
    }
    return null;
}

export async function fetchOpenRouterModels({
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
    maxPages = 5,
} = {}) {
    const started = Date.now();
    const outer = AbortSignal.timeout(sourceTimeoutMs);
    const models = [];
    let pages = 0;
    let timedOut = false;
    let error = null;
    let url = OPENROUTER_MODELS_URL;
    const seen = new Set();

    try {
        while (url && pages < maxPages) {
            if (seen.has(url)) break;
            seen.add(url);
            const payload = await getJson(url, { timeoutMs: requestTimeoutMs, signal: outer, retries: 2 });
            pages++;
            const batch = Array.isArray(payload?.data) ? payload.data
                : Array.isArray(payload?.models) ? payload.models
                    : Array.isArray(payload) ? payload
                        : [];
            models.push(...batch);
            url = nextPageUrl(payload, url);
            if (!url) break;
        }
    } catch (err) {
        timedOut = Boolean(err.timedOut) || err?.name === 'TimeoutError' || err?.name === 'AbortError' || /timeout|aborted/i.test(err?.message || '');
        error = err.message;
        if (!models.length) throw err;
    }

    return {
        models,
        fetched: models.length,
        pages,
        ms: Date.now() - started,
        timedOut,
        truncated: Boolean(error) && models.length > 0,
        error,
        source: 'openrouter-models',
        url: OPENROUTER_MODELS_URL,
    };
}
