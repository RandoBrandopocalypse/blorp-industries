// Official SEC EDGAR recent-filings Atom feed (no auth, no key).
// GET https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=D&count=40&output=atom
// GET https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&count=40&output=atom
// Fair-access policy: a descriptive User-Agent with contact info is required.
// https://www.sec.gov/os/accessing-edgar-data

export const SEC_CURRENT_URL = 'https://www.sec.gov/cgi-bin/browse-edgar';
// contact@example.com is a generic placeholder; set the contactEmail input to your own address (SEC fair-access policy).
export const UA = 'sec-edgar-fundraising-radar/1.1 (+https://apify.com; contact@example.com)';
export const DEFAULT_REQUEST_TIMEOUT_MS = 12000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 14000;
export const ALLOWED_COUNTS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 500];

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

export async function getText(url, { retries = 2, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, signal, accept = 'application/atom+xml, application/xml, text/xml, */*' } = {}) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
        const perReq = AbortSignal.timeout(timeoutMs);
        const combined = combineSignals([signal, perReq]);
        try {
            const res = await fetch(url, {
                headers: { 'User-Agent': UA, Accept: accept },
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
            const buf = await res.arrayBuffer();
            const charset = /charset=([^\s;]+)/i.exec(res.headers.get('content-type') || '')?.[1]
                || 'iso-8859-1';
            try {
                return new TextDecoder(charset).decode(buf);
            } catch {
                return new TextDecoder('iso-8859-1').decode(buf);
            }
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

export function nearestCount(n) {
    const want = Math.max(10, Math.min(500, Number(n) || 40));
    return ALLOWED_COUNTS.reduce((best, c) => (Math.abs(c - want) < Math.abs(best - want) ? c : best), ALLOWED_COUNTS[0]);
}

export function buildCurrentAtomUrl({ type = 'D', count = 40, start = 0 } = {}) {
    const url = new URL(SEC_CURRENT_URL);
    url.searchParams.set('action', 'getcurrent');
    url.searchParams.set('type', type);
    url.searchParams.set('count', String(nearestCount(count)));
    url.searchParams.set('output', 'atom');
    if (Number(start) > 0) url.searchParams.set('start', String(Number(start)));
    return url.toString();
}

function atomBlocks(xml, tag) {
    const re = new RegExp(`<(?:[\\w]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w]+:)?${tag}>`, 'gi');
    const out = [];
    let m;
    while ((m = re.exec(xml))) out.push(m[1]);
    return out;
}

function atomText(block, tag) {
    const re = new RegExp(`<(?:[\\w]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w]+:)?${tag}>`, 'i');
    const m = block.match(re);
    return m ? m[1].trim() : '';
}

function atomAttr(block, tag, attr) {
    const re = new RegExp(`<(?:[\\w]+:)?${tag}\\b([^>]*?)(?:/>|>)`, 'i');
    const m = block.match(re);
    if (!m) return '';
    const am = m[1].match(new RegExp(`\\b${attr}\\s*=\\s*"([^"]*)"`, 'i'))
        || m[1].match(new RegExp(`\\b${attr}\\s*=\\s*'([^']*)'`, 'i'));
    return am ? am[1] : '';
}

export function parseAtomEntries(xml) {
    const entries = [];
    const re = /<(?:[\w]+:)?entry\b[^>]*>([\s\S]*?)<\/(?:[\w]+:)?entry>/gi;
    let m;
    while ((m = re.exec(String(xml || '')))) {
        const block = m[1];
        entries.push({
            title: atomText(block, 'title'),
            updated: atomText(block, 'updated'),
            published: atomText(block, 'published'),
            summary: atomText(block, 'summary'),
            id: atomText(block, 'id'),
            href: atomAttr(block, 'link', 'href'),
            formType: atomAttr(block, 'category', 'term'),
        });
    }
    return entries;
}

export async function fetchFormFeed({
    type = 'D',
    count = 40,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    signal,
} = {}) {
    const url = buildCurrentAtomUrl({ type, count });
    const xml = await getText(url, { timeoutMs: requestTimeoutMs, signal });
    if (/^\s*</.test(xml) === false && /403|denied|unusual traffic/i.test(xml)) {
        const err = new Error(`SEC EDGAR refused the request for type=${type}. Check the User-Agent.`);
        err.fatal = true;
        throw err;
    }
    const entries = parseAtomEntries(xml);
    return { url, entries, xmlLength: xml.length };
}

export async function fetchSecFilings({
    mode = 'both',
    count = 40,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = {}) {
    const started = Date.now();
    const outer = AbortSignal.timeout(sourceTimeoutMs);
    const wantD = mode === 'form_d' || mode === 'both' || mode === 'd';
    const want8k = mode === '8k' || mode === 'both' || mode === '8-k';
    const out = {
        formD: [],
        form8k: [],
        ms: 0,
        timedOut: false,
        error: null,
        urls: [],
        mode,
    };
    try {
        const jobs = [];
        if (wantD) {
            jobs.push(fetchFormFeed({ type: 'D', count, requestTimeoutMs, signal: outer })
                .then((r) => { out.formD = r.entries; out.urls.push(r.url); }));
        }
        if (want8k) {
            jobs.push(fetchFormFeed({ type: '8-K', count, requestTimeoutMs, signal: outer })
                .then((r) => { out.form8k = r.entries; out.urls.push(r.url); }));
        }
        await Promise.all(jobs);
    } catch (err) {
        out.timedOut = Boolean(err.timedOut) || err?.name === 'TimeoutError' || err?.name === 'AbortError' || /timeout|aborted/i.test(err?.message || '');
        out.error = err.message;
        if (!out.formD.length && !out.form8k.length) throw err;
    }
    out.ms = Date.now() - started;
    return out;
}

export { atomBlocks };
