// Official MCP Registry (no auth, no key).
// Docs: https://registry.modelcontextprotocol.io/docs
// GET /v0/servers  OpenAPI: https://registry.modelcontextprotocol.io/openapi.yaml

import { REGISTRY_API } from './normalize.js';

export const UA = 'mcp-server-radar/1.2 (+https://apify.com; official MCP registry reader)';
export const DEFAULT_REQUEST_TIMEOUT_MS = 15000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 90000;
const PAGE_LIMIT = 100; // API maximum

export function buildListUrl({ cursor, search, updatedSince, version = 'latest', includeDeleted = false, limit = PAGE_LIMIT } = {}) {
    const url = new URL(`${REGISTRY_API}/v0/servers`);
    url.searchParams.set('limit', String(Math.max(1, Math.min(100, Number(limit) || PAGE_LIMIT))));
    if (version) url.searchParams.set('version', version);
    if (cursor) url.searchParams.set('cursor', cursor);
    const q = String(search || '').trim();
    if (q.length >= 3) url.searchParams.set('search', q);
    if (updatedSince) url.searchParams.set('updated_since', updatedSince);
    // The official API forces include_deleted=true when updated_since is set.
    if (includeDeleted || updatedSince) url.searchParams.set('include_deleted', 'true');
    return url.toString();
}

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
            if (timedOut) {
                err.timedOut = true;
            }
            throw err;
        }
    }
    throw lastErr;
}

export async function fetchOfficialRegistry(opts = {}) {
    const {
        search = '',
        updatedSince = '',
        version = 'latest',
        includeDeleted = false,
        requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
        sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
        maxPages = 500,
        maxRecords = Infinity,
        signal: externalSignal,
    } = opts;

    const sourceCtl = new AbortController();
    const timer = setTimeout(() => {
        const err = new Error(`Official registry timeout after ${sourceTimeoutMs}ms`);
        err.timedOut = true;
        sourceCtl.abort(err);
    }, Math.max(1000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));

    const signal = combineSignals([externalSignal, sourceCtl.signal]);
    const pages = [];
    const servers = [];
    let cursor = '';
    let timedOut = false;
    let truncated = false;
    let error = null;
    const started = Date.now();

    try {
        for (let i = 0; i < Math.max(1, Number(maxPages) || 500); i++) {
            if (servers.length >= maxRecords) {
                truncated = true;
                break;
            }
            const url = buildListUrl({
                cursor: cursor || undefined,
                search,
                updatedSince: updatedSince || undefined,
                version,
                includeDeleted,
            });
            const data = await getJson(url, { timeoutMs: requestTimeoutMs, signal, retries: 2 });
            const batch = Array.isArray(data?.servers) ? data.servers : [];
            pages.push({ page: i + 1, count: batch.length, url });
            for (const rec of batch) {
                if (servers.length >= maxRecords) {
                    truncated = true;
                    break;
                }
                servers.push(rec);
            }
            const next = data?.metadata?.nextCursor || data?.metadata?.next_cursor || '';
            if (!next || !batch.length) break;
            cursor = next;
        }
        if (pages.length >= (Number(maxPages) || 500) && cursor) truncated = true;
    } catch (err) {
        timedOut = Boolean(err.timedOut) || sourceCtl.signal.aborted;
        error = err.message;
        if (!timedOut && !servers.length) throw err;
    } finally {
        clearTimeout(timer);
    }

    return {
        source: 'official-registry',
        servers,
        pages: pages.length,
        fetched: servers.length,
        timedOut,
        truncated,
        error,
        ms: Date.now() - started,
        scanComplete: !timedOut && !truncated && !error,
    };
}
