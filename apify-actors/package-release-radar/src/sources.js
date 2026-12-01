// Official public package-registry APIs (no auth, no key):
// npm:   GET https://registry.npmjs.org/-/v1/search
// PyPI:  GET https://pypi.org/rss/updates.xml  and  GET https://pypi.org/pypi/<pkg>/json
// crates.io: GET https://crates.io/api/v1/crates  (requires a descriptive User-Agent)

export const NPM_SEARCH_URL = 'https://registry.npmjs.org/-/v1/search';
export const PYPI_RSS_URL = 'https://pypi.org/rss/updates.xml';
export const PYPI_JSON_URL = 'https://pypi.org/pypi';
export const CRATES_API_URL = 'https://crates.io/api/v1/crates';
export const UA = 'package-release-radar/1.1 (+https://apify.com; official npm/PyPI/crates.io reader)';
export const DEFAULT_REQUEST_TIMEOUT_MS = 12000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 14000;
export const ECOSYSTEMS = ['npm', 'pypi', 'crates'];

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

export async function getResponse(url, { retries = 2, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, signal, accept = 'application/json' } = {}) {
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
                err.status = res.status;
                err.fatal = true;
                throw err;
            }
            return res;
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

export async function getJson(url, opts = {}) {
    const res = await getResponse(url, { ...opts, accept: opts.accept || 'application/json' });
    return res.json();
}

export async function getText(url, opts = {}) {
    const res = await getResponse(url, { ...opts, accept: opts.accept || 'application/rss+xml, application/xml, text/xml, */*' });
    return res.text();
}

export function daysAgoIsoDate(days, now = new Date()) {
    const dt = new Date(now.getTime());
    dt.setDate(dt.getDate() - Math.max(0, Number(days) || 0));
    return dt.toISOString().slice(0, 10);
}

export function buildNpmSearchUrl({ text, size = 50, from = 0 } = {}) {
    const url = new URL(NPM_SEARCH_URL);
    const q = String(text || '').trim();
    url.searchParams.set('text', q.length >= 2 ? q.slice(0, 64) : `created:>${daysAgoIsoDate(30)}`);
    url.searchParams.set('size', String(Math.max(1, Math.min(250, Number(size) || 50))));
    url.searchParams.set('from', String(Math.max(0, Number(from) || 0)));
    return url.toString();
}

export function buildCratesUrl({ query = '', perPage = 50, sort = 'recent-updates', page = 1 } = {}) {
    const url = new URL(CRATES_API_URL);
    url.searchParams.set('sort', sort);
    url.searchParams.set('per_page', String(Math.max(1, Math.min(100, Number(perPage) || 50))));
    url.searchParams.set('page', String(Math.max(1, Number(page) || 1)));
    const q = String(query || '').trim();
    if (q) url.searchParams.set('q', q);
    return url.toString();
}

export function npmPackageUrl(name) {
    const n = String(name || '').trim();
    if (!n) return '';
    // Scoped packages: /@scope%2Fname
    return `https://registry.npmjs.org/${n.startsWith('@') ? n.replace('/', '%2F') : encodeURIComponent(n)}`;
}

export function pypiPackageUrl(name) {
    return `${PYPI_JSON_URL}/${encodeURIComponent(String(name || '').trim())}/json`;
}

export function cratesPackageUrl(name) {
    return `${CRATES_API_URL}/${encodeURIComponent(String(name || '').trim())}`;
}

export function parsePypiRss(xml) {
    const items = [];
    const re = /<item>([\s\S]*?)<\/item>/gi;
    let m;
    while ((m = re.exec(String(xml || '')))) {
        const block = m[1];
        const tag = (t) => {
            const mm = block.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`, 'i'));
            return mm ? mm[1].trim() : '';
        };
        items.push({
            title: tag('title'),
            link: tag('link'),
            description: tag('description'),
            pubDate: tag('pubDate'),
        });
    }
    return items;
}

export async function fetchNpmSearch({ text, size = 50, requestTimeoutMs, signal } = {}) {
    const url = buildNpmSearchUrl({ text, size });
    const payload = await getJson(url, { timeoutMs: requestTimeoutMs, signal });
    return { url, objects: Array.isArray(payload?.objects) ? payload.objects : [], total: payload?.total ?? 0 };
}

export async function fetchPypiRss({ requestTimeoutMs, signal } = {}) {
    const xml = await getText(PYPI_RSS_URL, { timeoutMs: requestTimeoutMs, signal });
    return { url: PYPI_RSS_URL, items: parsePypiRss(xml) };
}

export async function fetchCrates({ query = '', perPage = 50, requestTimeoutMs, signal } = {}) {
    const url = buildCratesUrl({ query, perPage });
    const payload = await getJson(url, { timeoutMs: requestTimeoutMs, signal });
    return { url, crates: Array.isArray(payload?.crates) ? payload.crates : [], meta: payload?.meta || {} };
}

export async function fetchWatchlist({ packages = [], ecosystems = ECOSYSTEMS, requestTimeoutMs, signal } = {}) {
    const names = (packages || []).map((p) => String(p || '').trim()).filter(Boolean);
    const ecos = new Set((ecosystems || []).map((e) => String(e).toLowerCase()));
    const raw = { npm: [], pypi: [], crates: [] };
    const jobs = [];
    for (const name of names.slice(0, 30)) {
        if (ecos.has('npm')) {
            jobs.push(getJson(npmPackageUrl(name), { timeoutMs: requestTimeoutMs, signal, retries: 1 })
                .then((j) => { raw.npm.push({ lookup: name, json: j }); })
                .catch(() => {}));
        }
        if (ecos.has('pypi')) {
            jobs.push(getJson(pypiPackageUrl(name), { timeoutMs: Math.min(8000, requestTimeoutMs || 8000), signal, retries: 1 })
                .then((j) => { raw.pypi.push({ lookup: name, json: j }); })
                .catch(() => {}));
        }
        if (ecos.has('crates')) {
            jobs.push(getJson(cratesPackageUrl(name), { timeoutMs: requestTimeoutMs, signal, retries: 1 })
                .then((j) => { raw.crates.push({ lookup: name, json: j }); })
                .catch(() => {}));
        }
    }
    await Promise.all(jobs);
    return raw;
}

export async function fetchReleases({
    ecosystems = ECOSYSTEMS,
    keyword = '',
    packages = [],
    perSource = 50,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
} = {}) {
    const started = Date.now();
    const outer = AbortSignal.timeout(sourceTimeoutMs);
    const ecos = (ecosystems || []).map((e) => String(e).toLowerCase()).filter((e) => ECOSYSTEMS.includes(e));
    const want = ecos.length ? ecos : [...ECOSYSTEMS];
    const out = {
        npm: [],
        pypi: [],
        crates: [],
        watch: { npm: [], pypi: [], crates: [] },
        urls: [],
        ms: 0,
        timedOut: false,
        error: null,
    };
    try {
        const jobs = [];
        const q = String(keyword || '').trim();
        if (want.includes('npm')) {
            jobs.push(fetchNpmSearch({ text: q, size: perSource, requestTimeoutMs, signal: outer })
                .then((r) => { out.npm = r.objects; out.urls.push(r.url); }));
        }
        if (want.includes('pypi')) {
            jobs.push(fetchPypiRss({ requestTimeoutMs, signal: outer })
                .then((r) => { out.pypi = r.items; out.urls.push(r.url); }));
        }
        if (want.includes('crates')) {
            jobs.push(fetchCrates({ query: q, perPage: Math.min(100, perSource), requestTimeoutMs, signal: outer })
                .then((r) => { out.crates = r.crates; out.urls.push(r.url); }));
        }
        if ((packages || []).length) {
            jobs.push(fetchWatchlist({ packages, ecosystems: want, requestTimeoutMs, signal: outer })
                .then((r) => { out.watch = r; }));
        }
        await Promise.all(jobs);
    } catch (err) {
        out.timedOut = Boolean(err.timedOut) || err?.name === 'TimeoutError' || err?.name === 'AbortError' || /timeout|aborted/i.test(err?.message || '');
        out.error = err.message;
        if (!out.npm.length && !out.pypi.length && !out.crates.length
            && !out.watch.npm.length && !out.watch.pypi.length && !out.watch.crates.length) throw err;
    }
    out.ms = Date.now() - started;
    return out;
}
