/**
 * arXiv AI Research Radar
 * Official arXiv Atom API (export.arxiv.org/api/query) — no API key, no HTML scraping.
 */
import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { pathToFileURL } from 'node:url';

export const SEARCH_API = 'https://export.arxiv.org/api/query';
export const UA = 'arxiv-ai-research-radar/1.1 (+https://apify.com; official arXiv Atom API reader)';

export const DEFAULT_REQUEST_TIMEOUT_MS = 10000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 20000;
export const DEFAULT_MAX_RESULTS = 50;
export const DEFAULT_CATEGORIES = Object.freeze(['cs.AI', 'cs.LG', 'cs.CL']);
export const VALID_SORTS = Object.freeze(['submittedDate', 'lastUpdatedDate', 'relevance']);
export const DEFAULT_SORT = 'submittedDate';
export const PAGE_SIZE = 100;

export const CATEGORY_ALIASES = Object.freeze({
    ai: 'cs.AI',
    lg: 'cs.LG',
    cl: 'cs.CL',
    cv: 'cs.CV',
    ml: 'stat.ML',
    'stat.ml': 'stat.ML',
    'cs.ai': 'cs.AI',
    'cs.lg': 'cs.LG',
    'cs.cl': 'cs.CL',
    'cs.cv': 'cs.CV',
    'cs.ne': 'cs.NE',
    'cs.ir': 'cs.IR',
});

export function clampInt(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function normalizeCategory(token) {
    const raw = String(token || '').trim();
    if (!raw) return '';
    const alias = CATEGORY_ALIASES[raw.toLowerCase()];
    if (alias) return alias;
    if (/^[a-z]{2,8}\.[A-Za-z0-9-]+$/.test(raw)) {
        const [ns, rest] = raw.split('.');
        return `${ns.toLowerCase()}.${rest}`;
    }
    return '';
}

export function parseCategories(raw) {
    const parts = Array.isArray(raw)
        ? raw
        : (raw == null || raw === '' ? [...DEFAULT_CATEGORIES] : String(raw).split(/[|,]/));
    const seen = new Set();
    const out = [];
    for (const p of parts) {
        const cat = normalizeCategory(p);
        if (!cat || seen.has(cat)) continue;
        seen.add(cat);
        out.push(cat);
    }
    return out.length ? out : [...DEFAULT_CATEGORIES];
}

export function parseSortBy(raw) {
    const s = String(raw ?? DEFAULT_SORT).trim();
    if (s === 'published' || s === 'submitted') return 'submittedDate';
    if (s === 'updated' || s === 'lastUpdated') return 'lastUpdatedDate';
    return VALID_SORTS.includes(s) ? s : DEFAULT_SORT;
}

export function applyDefaults(input = {}) {
    return {
        categories: parseCategories(input.categories ?? input.category),
        keyword: String(input.keyword ?? '').trim(),
        sortBy: parseSortBy(input.sortBy),
        maxResults: clampInt(input.maxResults, DEFAULT_MAX_RESULTS, 1, 1000),
        requestTimeoutMs: clampInt(input.requestTimeoutMs, DEFAULT_REQUEST_TIMEOUT_MS, 3000, 30000),
        sourceTimeoutMs: clampInt(input.sourceTimeoutMs, DEFAULT_SOURCE_TIMEOUT_MS, 5000, 120000),
    };
}

export function quoteQueryTerm(value) {
    const s = String(value || '').trim();
    if (!s) return '';
    const escaped = s.replace(/"/g, '\\"');
    return /\s/.test(s) ? `"${escaped}"` : escaped;
}

export function buildSearchQuery({ categories = DEFAULT_CATEGORIES, keyword = '' } = {}) {
    const cats = (categories.length ? categories : DEFAULT_CATEGORIES).map((c) => `cat:${c}`);
    const catClause = cats.length === 1 ? cats[0] : `(${cats.join(' OR ')})`;
    const kw = quoteQueryTerm(keyword);
    return kw ? `all:${kw} AND ${catClause}` : catClause;
}

export function buildSearchUrl(opts = {}) {
    const categories = Array.isArray(opts.categories) ? opts.categories : parseCategories(opts.categories);
    const sortBy = parseSortBy(opts.sortBy);
    const url = new URL(SEARCH_API);
    url.searchParams.set('search_query', buildSearchQuery({ categories, keyword: opts.keyword }));
    url.searchParams.set('start', String(Math.max(0, Number(opts.start) || 0)));
    url.searchParams.set('max_results', String(clampInt(opts.maxResults ?? opts.pageSize, 50, 1, PAGE_SIZE)));
    url.searchParams.set('sortBy', sortBy);
    url.searchParams.set('sortOrder', 'descending');
    return url.toString();
}

export function unescapeXml(value) {
    return String(value || '')
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&apos;/g, "'")
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim();
}

export function firstTag(xml, names) {
    const list = Array.isArray(names) ? names : [names];
    for (const name of list) {
        const re = new RegExp(`<(?:[\\w]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w]+:)?${name}>`, 'i');
        const m = xml.match(re);
        if (m) return unescapeXml(m[1]);
    }
    return '';
}

export function allTags(xml, name) {
    const re = new RegExp(`<(?:[\\w]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w]+:)?${name}>`, 'gi');
    const out = [];
    let m;
    while ((m = re.exec(xml))) out.push(unescapeXml(m[1]));
    return out;
}

export function attrValues(xml, tag, attr) {
    const re = new RegExp(`<(?:[\\w]+:)?${tag}\\b[^>]*\\b${attr}="([^"]+)"[^>]*\\/?>`, 'gi');
    const out = [];
    let m;
    while ((m = re.exec(xml))) out.push(unescapeXml(m[1]));
    return out;
}

export function parseArxivId(idUrl) {
    const s = String(idUrl || '').trim();
    const m = s.match(/\/abs\/(.+?)(?:v(\d+))?\/?$/);
    if (!m) return { arxivId: s, version: '' };
    return { arxivId: m[1], version: m[2] ? `v${m[2]}` : '' };
}

export function parseEntry(xml) {
    const idUrl = firstTag(xml, 'id');
    const { arxivId, version } = parseArxivId(idUrl);
    const title = firstTag(xml, 'title');
    const summary = firstTag(xml, 'summary');
    const published = firstTag(xml, 'published');
    const updated = firstTag(xml, 'updated');
    const authors = allTags(xml, 'name');
    const categories = attrValues(xml, 'category', 'term');
    const primary = attrValues(xml, 'primary_category', 'term')[0] || categories[0] || '';
    const links = [];
    const linkRe = /<link\b([^>]*)\/?>/gi;
    let lm;
    while ((lm = linkRe.exec(xml))) {
        const attrs = lm[1];
        const href = (attrs.match(/\bhref="([^"]+)"/) || [])[1] || '';
        const type = (attrs.match(/\btype="([^"]+)"/) || [])[1] || '';
        const rel = (attrs.match(/\brel="([^"]+)"/) || [])[1] || '';
        const titleAttr = (attrs.match(/\btitle="([^"]+)"/) || [])[1] || '';
        links.push({ href, type, rel, title: titleAttr });
    }
    const pdf = links.find((l) => l.type === 'application/pdf' || l.title === 'pdf');
    const abs = links.find((l) => l.rel === 'alternate' || /\/abs\//.test(l.href));
    const pdfUrl = pdf?.href || (arxivId ? `https://arxiv.org/pdf/${arxivId}` : '');
    const absUrl = abs?.href || (arxivId ? `https://arxiv.org/abs/${arxivId}` : '');
    return {
        arxivId,
        version,
        title,
        authors,
        primaryCategory: primary,
        categories,
        published,
        updated,
        summary,
        pdfUrl,
        absUrl,
        source: 'arxiv',
    };
}

export function parseAtomFeed(xml) {
    const text = String(xml || '');
    const totalRaw = firstTag(text, 'totalResults');
    const totalResults = Number(totalRaw);
    const chunks = text.split(/<entry\b[^>]*>/i).slice(1).map((chunk) => {
        const end = chunk.search(/<\/entry>/i);
        return end >= 0 ? chunk.slice(0, end) : chunk;
    });
    const entries = chunks.map(parseEntry).filter((e) => e.arxivId);
    return {
        totalResults: Number.isFinite(totalResults) ? totalResults : entries.length,
        entries,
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

export async function getText(url, { retries = 2, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, signal } = {}) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
        const perReq = AbortSignal.timeout(timeoutMs);
        const combined = combineSignals([signal, perReq]);
        try {
            const res = await fetch(url, {
                method: 'GET',
                headers: { 'User-Agent': UA, Accept: 'application/atom+xml, application/xml, text/xml, */*' },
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
            return await res.text();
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

export async function fetchPapers(opts = {}) {
    const input = applyDefaults(opts);
    const sourceCtl = new AbortController();
    const timer = setTimeout(() => {
        const err = new Error(`arXiv search timeout after ${input.sourceTimeoutMs}ms`);
        err.timedOut = true;
        sourceCtl.abort(err);
    }, Math.max(1000, Number(input.sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));

    const signal = combineSignals([opts.signal, sourceCtl.signal]);
    const started = Date.now();
    const records = [];
    let totalResults = null;
    let pages = 0;
    let timedOut = false;
    let error = null;
    let truncated = false;

    try {
        let start = 0;
        while (records.length < input.maxResults && pages < 15) {
            const pageSize = Math.min(PAGE_SIZE, input.maxResults - records.length);
            const url = buildSearchUrl({
                categories: input.categories,
                keyword: input.keyword,
                sortBy: input.sortBy,
                start,
                pageSize,
            });
            const xml = await getText(url, { timeoutMs: input.requestTimeoutMs, signal, retries: 2 });
            const feed = parseAtomFeed(xml);
            if (Number.isFinite(feed.totalResults)) totalResults = feed.totalResults;
            pages++;
            for (const rec of feed.entries) {
                records.push(rec);
                if (records.length >= input.maxResults) {
                    truncated = true;
                    break;
                }
            }
            if (!feed.entries.length || feed.entries.length < pageSize) break;
            start += feed.entries.length;
        }
        if (totalResults && records.length < input.maxResults && records.length < totalResults) truncated = true;
    } catch (err) {
        timedOut = Boolean(err.timedOut) || sourceCtl.signal.aborted;
        error = err.message;
        if (!timedOut && !records.length) {
            clearTimeout(timer);
            throw err;
        }
    } finally {
        clearTimeout(timer);
    }

    return {
        source: 'arxiv',
        records,
        pages,
        fetched: records.length,
        totalResults,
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
        `Searching arXiv (categories=${input.categories.join(',')}, keyword=${input.keyword || '(none)'}, sortBy=${input.sortBy}, maxResults=${input.maxResults}).`,
    );

    const result = await fetchPapers(input);
    if (result.error) log.warning(`Search ended early: ${result.error}`);
    log.info(
        `arXiv returned ${result.fetched} records from ${result.pages} page(s), totalResults=${result.totalResults}, ${result.ms}ms (timedOut=${result.timedOut}, truncated=${result.truncated}).`,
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
        categories: input.categories,
        keyword: input.keyword || null,
        sortBy: input.sortBy,
        totalResults: result.totalResults,
        pages: result.pages,
        fetchMs: result.ms,
        timedOut: result.timedOut,
        truncated: result.truncated,
        fetchError: result.error || null,
        papersOutput: pushed,
        chargeLimitHit,
        source: result.source,
    };
    await Actor.setValue('OUTPUT', summary);
    log.info(`Done. Output ${pushed} ${pushed === 1 ? 'paper' : 'papers'}.`);
    await Actor.exit();
    return summary;
}

if (isMainModule()) {
    await run();
}
