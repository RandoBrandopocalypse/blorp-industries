// Official DeFiLlama public data API (no auth, no key).
// GET https://api.llama.fi/protocols
// GET https://yields.llama.fi/pools
// Docs: https://defillama.com/docs/api
// This Actor is objective data plumbing only — not investment advice.

export const PROTOCOLS_URL = 'https://api.llama.fi/protocols';
export const YIELDS_URL = 'https://yields.llama.fi/pools';
export const UA = 'defillama-protocol-radar/1.1 (+https://apify.com; official DeFiLlama public data reader)';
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

export function normalizeMode(value) {
    const s = String(value || 'protocols').trim().toLowerCase();
    if (s === 'yields' || s === 'yield' || s === 'pools') return 'yields';
    if (s === 'both') return 'both';
    return 'protocols';
}

export async function fetchDefiLlama({
    mode = 'protocols',
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = {}) {
    const started = Date.now();
    const outer = AbortSignal.timeout(sourceTimeoutMs);
    const m = normalizeMode(mode);
    const out = {
        protocols: [],
        yields: [],
        urls: [],
        ms: 0,
        timedOut: false,
        error: null,
        mode: m,
    };
    try {
        const jobs = [];
        if (m === 'protocols' || m === 'both') {
            jobs.push(getJson(PROTOCOLS_URL, { timeoutMs: requestTimeoutMs, signal: outer })
                .then((data) => {
                    out.protocols = Array.isArray(data) ? data : (Array.isArray(data?.protocols) ? data.protocols : []);
                    out.urls.push(PROTOCOLS_URL);
                }));
        }
        if (m === 'yields' || m === 'both') {
            jobs.push(getJson(YIELDS_URL, { timeoutMs: requestTimeoutMs, signal: outer })
                .then((data) => {
                    out.yields = Array.isArray(data?.data) ? data.data : (Array.isArray(data) ? data : []);
                    out.urls.push(YIELDS_URL);
                }));
        }
        await Promise.all(jobs);
    } catch (err) {
        out.timedOut = Boolean(err.timedOut) || err?.name === 'TimeoutError' || err?.name === 'AbortError' || /timeout|aborted/i.test(err?.message || '');
        out.error = err.message;
        if (!out.protocols.length && !out.yields.length) throw err;
    }
    out.ms = Date.now() - started;
    return out;
}
