// hardening.js — shared safety + quality layer (Radar upgrade, 2026-11-30).
// Imported FIRST by src/main.js. It wraps fetch and the Apify SDK so every
// radar gets the same behavior without rewriting each data source:
//   * polite per-host rate limiting, retries with exponential backoff + jitter,
//     Retry-After support (capped), and a clear error after the last attempt
//   * in-run de-duplication on a stable recordId
//   * optional incremental mode ("only new since last run") with saved state
//   * PII guard: contact emails / phone numbers are redacted from free text and
//     contact-email fields are emptied unless the user opts in
//   * uniform output fields: recordId, scrapedAt, actorVersion
//   * hard run-time limit, clean failure messages, and a RUN_STATS record
// No secrets live here. Nothing is sent anywhere except the source APIs.
import { Actor, log } from 'apify';
import { createHash } from 'node:crypto';
import config from './radar.config.js';

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Phone-like: +1 (555) 123-4567, 555-123-4567, 555.123.4567. Requires separators so IDs/dates survive.
const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g;
const FREE_TEXT_MIN = 40; // only strings this long (prose) get phone redaction

export const stats = {
    actor: config.slug,
    actorVersion: config.version,
    startedAt: new Date().toISOString(),
    httpRequests: 0,
    httpRetries: 0,
    httpFailures: 0,
    itemsReceived: 0,
    itemsWritten: 0,
    duplicatesDropped: 0,
    alreadySeenDropped: 0,
    piiRedactions: 0,
    incremental: false,
    stoppedAtTimeLimit: false,
};

let settings = {
    onlyNewItems: false,
    stateKey: '',
    includeContactEmails: false,
    maxRunSeconds: 300,
    contactEmail: '',
};

// ---------- polite fetch ----------
const origFetch = globalThis.fetch;
const nextSlot = new Map(); // host -> earliest next request time
const sleep = (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new Error('aborted'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener?.('abort', () => { clearTimeout(t); reject(signal.reason ?? new Error('aborted')); }, { once: true });
});

function hostOf(url) {
    try { return new URL(typeof url === 'string' ? url : url.url).host; } catch { return ''; }
}

async function waitTurn(host, signal) {
    const gap = (config.hostIntervalsMs && config.hostIntervalsMs[host]) ?? config.minIntervalMs ?? 100;
    const now = Date.now();
    const at = Math.max(now, nextSlot.get(host) || 0);
    nextSlot.set(host, at + gap);
    if (at > now) await sleep(at - now, signal);
}

function withContact(init) {
    if (!settings.contactEmail || !init?.headers) return init;
    const h = new Headers(init.headers);
    const ua = h.get('user-agent');
    if (ua && ua.includes('contact@example.com')) h.set('user-agent', ua.replaceAll('contact@example.com', settings.contactEmail));
    return { ...init, headers: h };
}

const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504]);
export async function politeFetch(url, init = {}) {
    const host = hostOf(url);
    const retries = config.fetchRetries ?? 2;
    const signal = init.signal;
    init = withContact(init);
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
        await waitTurn(host, signal);
        stats.httpRequests++;
        try {
            const res = await origFetch(url, init);
            if (!RETRYABLE.has(res.status) || attempt === retries) {
                if (!res.ok) stats.httpFailures++;
                return res;
            }
            const ra = Number(res.headers.get('retry-after'));
            const wait = Number.isFinite(ra) && ra > 0 ? Math.min(15000, ra * 1000) : backoff(attempt);
            stats.httpRetries++;
            log.warning(`${host} answered HTTP ${res.status}; retrying in ${wait}ms (attempt ${attempt + 1}/${retries}).`);
            try { await res.body?.cancel(); } catch { /* ignore */ }
            await sleep(wait, signal);
        } catch (err) {
            lastErr = err;
            // The caller's own timeout/abort wins: never retry past it.
            if (signal?.aborted || err?.name === 'AbortError' || err?.name === 'TimeoutError' || attempt === retries) {
                stats.httpFailures++;
                throw err;
            }
            stats.httpRetries++;
            const wait = backoff(attempt);
            log.warning(`${host} network error (${err?.message || err}); retrying in ${wait}ms.`);
            await sleep(wait, signal);
        }
    }
    throw lastErr || new Error(`Request to ${host} failed.`);
}
function backoff(attempt) {
    return Math.min(8000, 600 * 2 ** attempt) + Math.floor(Math.random() * 300);
}
if (typeof origFetch === 'function') globalThis.fetch = politeFetch;

// ---------- record helpers ----------
export function recordIdOf(item) {
    const fields = config.idFields || [];
    const parts = fields.map((f) => item?.[f]).filter((v) => v !== undefined && v !== null && v !== '');
    const basis = parts.length ? `${config.slug}|${parts.join('|')}` : `${config.slug}|${JSON.stringify(item)}`;
    return createHash('sha1').update(basis).digest('hex').slice(0, 20);
}

export function scrubPII(item, includeContactEmails = false) {
    const out = Array.isArray(item) ? [] : {};
    for (const [k, v] of Object.entries(item)) {
        if ((config.contactFields || []).includes(k)) {
            if (includeContactEmails) { out[k] = v; continue; }
            const empty = Array.isArray(v) ? [] : (typeof v === 'string' ? '' : null);
            if (Array.isArray(v) ? v.length : v) stats.piiRedactions++;
            out[k] = empty;
            continue;
        }
        out[k] = scrubValue(v, includeContactEmails);
    }
    return out;
}
function scrubValue(v, keepEmails) {
    if (typeof v === 'string') {
        let s = v;
        if (!keepEmails && EMAIL_RE.test(s)) { EMAIL_RE.lastIndex = 0; s = s.replace(EMAIL_RE, '[email removed]'); stats.piiRedactions++; }
        EMAIL_RE.lastIndex = 0;
        if (!keepEmails && s.length >= FREE_TEXT_MIN && PHONE_RE.test(s)) { PHONE_RE.lastIndex = 0; s = s.replace(PHONE_RE, '[phone removed]'); stats.piiRedactions++; }
        PHONE_RE.lastIndex = 0;
        return s;
    }
    if (Array.isArray(v)) return v.map((x) => scrubValue(x, keepEmails));
    if (v && typeof v === 'object') {
        const o = {};
        for (const [k, x] of Object.entries(v)) o[k] = scrubValue(x, keepEmails);
        return o;
    }
    return v;
}

// ---------- state for incremental mode ----------
const seenThisRun = new Set();
let seenBefore = new Set();
let stateStore = null;
const STATE_LIMIT = 50000;
function stateRecordKey() {
    const raw = (settings.stateKey || 'default').replace(/[^a-zA-Z0-9!\-_.'()]/g, '-').slice(0, 200);
    return `SEEN-${raw}`;
}

// ---------- SDK wrappers ----------
const origInit = Actor.init.bind(Actor);
const origPush = Actor.pushData.bind(Actor);
const origExit = Actor.exit.bind(Actor);
let initialized = false;
let timer = null;

Actor.init = async function hardenedInit(...args) {
    const r = await origInit(...args);
    if (initialized) return r;
    initialized = true;
    const input = (await Actor.getInput()) || {};
    settings = {
        onlyNewItems: config.ownIncremental ? false : Boolean(input.onlyNewItems),
        stateKey: String(input.stateKey || '').trim(),
        includeContactEmails: Boolean(input.includeContactEmails),
        maxRunSeconds: clampInt(input.maxRunSeconds, 30, 3600, config.defaultMaxRunSeconds || 300),
        contactEmail: validEmail(input.contactEmail) ? String(input.contactEmail).trim() : '',
    };
    validateCommon(input);
    if (settings.contactEmail) globalThis.__radarContactEmail = settings.contactEmail;
    stats.incremental = settings.onlyNewItems;
    if (settings.onlyNewItems) {
        stateStore = await Actor.openKeyValueStore(`${config.slug}-state`);
        const prev = (await stateStore.getValue(stateRecordKey())) || [];
        seenBefore = new Set(Array.isArray(prev) ? prev : []);
        log.info(`Incremental mode: ${seenBefore.size} previously seen records loaded (state "${settings.stateKey || 'default'}").`);
    }
    timer = setTimeout(async () => {
        stats.stoppedAtTimeLimit = true;
        log.warning(`Run reached maxRunSeconds=${settings.maxRunSeconds}; saving what was collected and stopping.`);
        // Actors that buffer results can register globalThis.__radarFlush to write partial results first.
        if (typeof globalThis.__radarFlush === 'function') {
            try { await globalThis.__radarFlush(); } catch (err) { log.warning(`Partial flush failed: ${err?.message || err}`); }
        }
        await finalize();
        await origExit({ statusMessage: `Stopped at the ${settings.maxRunSeconds}s time limit with ${stats.itemsWritten} items.` });
    }, settings.maxRunSeconds * 1000);
    timer.unref?.();
    return r;
};

Actor.pushData = async function hardenedPush(data, ...rest) {
    const list = Array.isArray(data) ? data : [data];
    const keep = [];
    const scrapedAt = new Date().toISOString();
    for (const raw of list) {
        if (!raw || typeof raw !== 'object') continue;
        stats.itemsReceived++;
        const recordId = recordIdOf(raw);
        if (seenThisRun.has(recordId)) { stats.duplicatesDropped++; continue; }
        seenThisRun.add(recordId);
        if (settings.onlyNewItems && seenBefore.has(recordId)) { stats.alreadySeenDropped++; continue; }
        keep.push({ recordId, ...scrubPII(raw, settings.includeContactEmails), scrapedAt, actorVersion: config.version });
    }
    if (!keep.length) return {};
    const res = await origPush(keep, ...rest);
    stats.itemsWritten += keep.length;
    return res;
};

async function finalize() {
    if (timer) clearTimeout(timer);
    stats.finishedAt = new Date().toISOString();
    if (settings.onlyNewItems && stateStore) {
        const merged = [...seenBefore, ...seenThisRun];
        await stateStore.setValue(stateRecordKey(), merged.slice(-STATE_LIMIT));
    }
    await Actor.setValue('RUN_STATS', stats);
    try {
        const out = await Actor.getValue('OUTPUT');
        if (out && typeof out === 'object') await Actor.setValue('OUTPUT', { ...out, itemsWritten: stats.itemsWritten, runStats: stats });
    } catch { /* OUTPUT is optional */ }
}

let exiting = false;
Actor.exit = async function hardenedExit(...args) {
    if (exiting) return;
    exiting = true;
    await finalize();
    const msg = settings.onlyNewItems && stats.itemsWritten === 0
        ? `No new records since the last run (${stats.alreadySeenDropped} already seen).`
        : `Done: ${stats.itemsWritten} records written${stats.duplicatesDropped ? `, ${stats.duplicatesDropped} duplicates dropped` : ''}${settings.onlyNewItems ? `, ${stats.alreadySeenDropped} already seen` : ''}.`;
    const opts = (args[0] && typeof args[0] === 'object') ? args[0] : {};
    return origExit({ statusMessage: msg, ...opts });
};

async function failClean(err) {
    if (exiting) return;
    exiting = true;
    const message = (err && err.message) ? err.message : String(err);
    log.error(`Run failed: ${message}`);
    try { await finalize(); } catch { /* ignore */ }
    await Actor.fail(`Run failed: ${message.slice(0, 500)}`);
}
process.on('uncaughtException', failClean);
process.on('unhandledRejection', failClean);

// ---------- validation helpers ----------
function clampInt(v, min, max, dflt) {
    const n = Number.parseInt(v, 10);
    if (!Number.isFinite(n)) return dflt;
    return Math.max(min, Math.min(max, n));
}
function validEmail(v) {
    return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
}
function validateCommon(input) {
    if (input.webhookUrl) {
        let u;
        try { u = new URL(String(input.webhookUrl)); } catch { throw new Error('webhookUrl is not a valid URL. Use a full https:// address or leave it empty.'); }
        if (u.protocol !== 'https:') throw new Error('webhookUrl must use https://.');
        if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[::1\])/i.test(u.hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(u.hostname)) {
            throw new Error('webhookUrl cannot point to a private or local network address.');
        }
    }
    if (input.contactEmail && !validEmail(input.contactEmail)) throw new Error('contactEmail does not look like an email address.');
    if (input.maxResults !== undefined && (!Number.isFinite(Number(input.maxResults)) || Number(input.maxResults) < 1)) {
        throw new Error('maxResults must be a positive number.');
    }
}
