/**
 * US Federal Grants Radar
 * Official Grants.gov Search API (POST /v1/api/search2) — no API key, no HTML scraping.
 */
import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { pathToFileURL } from 'node:url';

export const SEARCH_API = 'https://api.grants.gov/v1/api/search2';
export const FETCH_OPP_API = 'https://api.grants.gov/v1/api/fetchOpportunity';
export const OPPORTUNITY_URL_PREFIX = 'https://www.grants.gov/search-results-detail/';
export const UA = 'us-federal-grants-radar/1.1 (+https://apify.com; Grants.gov public API reader)';

export const DEFAULT_REQUEST_TIMEOUT_MS = 10000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 20000;
export const DEFAULT_MAX_RESULTS = 50;
export const DEFAULT_OPP_STATUSES = ['posted'];
export const MAX_ROWS_PER_PAGE = 100;
export const VALID_OPP_STATUSES = Object.freeze(['posted', 'forecasted', 'closed', 'archived']);
export const DEFAULT_SORT_BY = 'openDate|desc';

/** Official Grants.gov funding-category codes from the live search2 facet list (Nov 26, 2026). */
export const FUNDING_CATEGORIES = Object.freeze({
    AG: 'Agriculture',
    AR: 'Arts',
    BC: 'Business and Commerce',
    CD: 'Community Development',
    CP: 'Consumer Protection',
    DPR: 'Disaster Prevention and Relief',
    ED: 'Education',
    ELT: 'Employment, Labor and Training',
    EN: 'Energy',
    ENV: 'Environment',
    FN: 'Food and Nutrition',
    HL: 'Health',
    HO: 'Housing',
    HU: 'Humanities',
    ISS: 'Income Security and Social Services',
    IIJ: 'Infrastructure Investment and Jobs Act (IIJA)',
    LJL: 'Law, Justice and Legal Services',
    NR: 'Natural Resources',
    OZ: 'Opportunity Zone Benefits',
    O: 'Other',
    RT: 'Recreation and Tourism',
    RD: 'Regional Development',
    ST: 'Science and Technology and other Research and Development',
    T: 'Transportation',
});

export function clampInt(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function parseOppStatuses(raw) {
    let parts = [];
    if (raw == null || raw === '') {
        parts = [...DEFAULT_OPP_STATUSES];
    } else if (Array.isArray(raw)) {
        parts = raw;
    } else {
        parts = String(raw).split(/[|,]/);
    }
    const seen = new Set();
    const out = [];
    for (const p of parts) {
        const s = String(p || '').trim().toLowerCase();
        if (!VALID_OPP_STATUSES.includes(s) || seen.has(s)) continue;
        seen.add(s);
        out.push(s);
    }
    return out.length ? out : [...DEFAULT_OPP_STATUSES];
}

export function parseFundingCategories(raw) {
    const parts = Array.isArray(raw)
        ? raw
        : (raw == null || raw === '' ? [] : String(raw).split(/[|,]/));
    const seen = new Set();
    const out = [];
    for (const p of parts) {
        const token = String(p || '').trim();
        if (!token) continue;
        const code = resolveFundingCategoryCode(token);
        if (!code || seen.has(code)) continue;
        seen.add(code);
        out.push(code);
    }
    return out;
}

export function resolveFundingCategoryCode(token) {
    const t = String(token || '').trim();
    if (!t) return '';
    const upper = t.toUpperCase();
    if (Object.prototype.hasOwnProperty.call(FUNDING_CATEGORIES, upper)) return upper;
    const lower = t.toLowerCase();
    for (const [code, name] of Object.entries(FUNDING_CATEGORIES)) {
        const n = name.toLowerCase();
        if (n === lower || n.startsWith(lower) || lower.startsWith(n)) return code;
    }
    // Unknown short official-style codes are passed through in case Grants.gov adds one.
    if (/^[A-Z]{1,4}$/i.test(t)) return upper;
    return '';
}

export function fundingCategoryLabel(code) {
    const c = String(code || '').toUpperCase();
    return FUNDING_CATEGORIES[c] || c || '';
}

export function applyDefaults(input = {}) {
    return {
        keyword: String(input.keyword ?? '').trim(),
        agency: String(input.agency ?? '').trim(),
        oppStatuses: parseOppStatuses(input.oppStatuses),
        fundingCategories: parseFundingCategories(input.fundingCategories),
        maxResults: clampInt(input.maxResults, DEFAULT_MAX_RESULTS, 1, 1000),
        sortBy: String(input.sortBy || DEFAULT_SORT_BY).trim() || DEFAULT_SORT_BY,
        enrichDetails: input.enrichDetails !== false,
        requestTimeoutMs: clampInt(input.requestTimeoutMs, DEFAULT_REQUEST_TIMEOUT_MS, 3000, 30000),
        sourceTimeoutMs: clampInt(input.sourceTimeoutMs, DEFAULT_SOURCE_TIMEOUT_MS, 5000, 120000),
    };
}

export function buildSearchBody(opts = {}) {
    const body = {
        oppStatuses: Array.isArray(opts.oppStatuses)
            ? opts.oppStatuses.join('|')
            : String(opts.oppStatuses || 'posted'),
        rows: clampInt(opts.rows, 25, 1, MAX_ROWS_PER_PAGE),
        startRecordNum: Math.max(0, Number(opts.startRecordNum) || 0),
    };
    const keyword = String(opts.keyword || '').trim();
    if (keyword) body.keyword = keyword;
    if (Array.isArray(opts.fundingCategories) && opts.fundingCategories.length) {
        body.fundingCategories = opts.fundingCategories.join('|');
    }
    const agencies = String(opts.agencies || '').trim();
    if (agencies) body.agencies = agencies;
    const sortBy = String(opts.sortBy || '').trim();
    if (sortBy) body.sortBy = sortBy;
    return body;
}

export function normalizeDate(value) {
    if (value == null) return '';
    const s = String(value).trim();
    if (!s) return '';
    const mdY = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (mdY) return `${mdY[3]}-${mdY[1].padStart(2, '0')}-${mdY[2].padStart(2, '0')}`;
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?!\d)/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const stamped = s.match(/^(\d{4})-(\d{2})-(\d{2})-\d{2}-\d{2}-\d{2}$/);
    if (stamped) return `${stamped[1]}-${stamped[2]}-${stamped[3]}`;
    return s;
}

export function buildOpportunityUrl(id) {
    if (id == null) return '';
    const s = String(id).trim();
    if (!s) return '';
    return `${OPPORTUNITY_URL_PREFIX}${encodeURIComponent(s)}`;
}

export function stripHtml(value) {
    return String(value || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/\s+/g, ' ')
        .trim();
}

export function cleanAward(value) {
    if (value == null) return null;
    const s = String(value).trim();
    if (!s || /^none$/i.test(s)) return null;
    const n = Number(String(s).replace(/[$,]/g, ''));
    return Number.isFinite(n) ? n : s;
}

export function normalizeFundingList(raw) {
    const list = Array.isArray(raw) ? raw : [];
    const codes = [];
    const names = [];
    const seen = new Set();
    for (const item of list) {
        let code = '';
        let name = '';
        if (typeof item === 'string') {
            code = resolveFundingCategoryCode(item) || item;
        } else if (item && typeof item === 'object') {
            code = String(item.id || item.value || item.code || '').toUpperCase();
            name = String(item.description || item.label || item.name || '').trim();
            if (!code && name) code = resolveFundingCategoryCode(name);
        }
        if (!code || seen.has(code)) continue;
        seen.add(code);
        codes.push(code);
        names.push(name || fundingCategoryLabel(code));
    }
    return { codes, names, label: names.join('; ') };
}

export function normalizeHit(hit = {}) {
    const id = hit.id != null ? String(hit.id) : '';
    const funding = normalizeFundingList(hit.fundingActivityCategories || hit.fundingCategories);
    return {
        opportunityId: id,
        opportunityNumber: String(hit.number || hit.opportunityNumber || '').trim(),
        title: String(hit.title || hit.opportunityTitle || '').trim(),
        agency: String(hit.agency || hit.agencyName || '').trim(),
        agencyCode: String(hit.agencyCode || '').trim(),
        status: String(hit.oppStatus || hit.status || '').trim().toLowerCase(),
        openDate: normalizeDate(hit.openDate || hit.postingDateStr || hit.postingDate),
        closeDate: normalizeDate(hit.closeDate || hit.responseDateStr || hit.responseDate),
        fundingCategories: funding.codes,
        fundingCategory: funding.label,
        opportunityUrl: buildOpportunityUrl(id),
        docType: String(hit.docType || '').trim(),
        cfdaList: Array.isArray(hit.cfdaList) ? hit.cfdaList.map((c) => String(c)) : [],
        source: 'grants.gov',
    };
}

export function mergeDetail(record, detail) {
    if (!detail || typeof detail !== 'object') return record;
    const syn = detail.synopsis || {};
    const funding = normalizeFundingList(syn.fundingActivityCategories);
    const category = detail.opportunityCategory || {};
    return {
        ...record,
        fundingCategories: funding.codes.length ? funding.codes : record.fundingCategories,
        fundingCategory: funding.label || record.fundingCategory,
        awardCeiling: cleanAward(syn.awardCeiling),
        awardFloor: cleanAward(syn.awardFloor),
        costSharing: typeof syn.costSharing === 'boolean' ? syn.costSharing : null,
        opportunityCategory: String(category.description || category.category || '').trim(),
        agencyContactEmail: String(syn.agencyContactEmail || '').trim(),
        fundingDescUrl: String(syn.fundingDescLinkUrl || '').trim(),
        archiveDate: normalizeDate(syn.archiveDateStr || syn.archiveDate),
        summary: stripHtml(syn.synopsisDesc || '').slice(0, 500),
    };
}

export function matchesAgency(record, agencyQuery) {
    const q = String(agencyQuery || '').trim().toLowerCase();
    if (!q) return true;
    const code = String(record.agencyCode || '').trim().toLowerCase();
    const name = String(record.agency || '').trim().toLowerCase();
    const compact = (s) => s.replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
    const nq = compact(q);
    const nname = compact(name);
    if (code === q) return true;
    if (code.startsWith(q)) return true;
    if (q.length >= 2 && code.includes(q)) return true;
    if (nname === nq || nname.includes(nq)) return true;
    // "NIH" in "HHS-NIH11" or "National Institutes of Health"
    const tokens = nq.split(/\s+/).filter(Boolean);
    if (tokens.length > 1 && tokens.every((t) => nname.includes(t))) return true;
    return false;
}

export function looksLikeAgencyCode(agency) {
    const s = String(agency || '').trim();
    // Leaf or standalone codes such as HHS-NIH11, NSF, NASA. Names with spaces are not codes.
    return /^[A-Za-z]{2,}(-[A-Za-z0-9]+)*$/.test(s) && !/\s/.test(s);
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

export async function postJson(url, body, { retries = 2, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, signal } = {}) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
        const perReq = AbortSignal.timeout(timeoutMs);
        const combined = combineSignals([signal, perReq]);
        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'User-Agent': UA,
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(body),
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
            const data = await res.json();
            if (data && typeof data === 'object' && data.errorcode && Number(data.errorcode) !== 0) {
                const err = new Error(`Grants.gov errorcode ${data.errorcode}: ${data.msg || 'unknown error'}`);
                err.transient = true;
                throw err;
            }
            return data;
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

export async function mapWithConcurrency(items, limit, fn) {
    const out = new Array(items.length);
    let i = 0;
    const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
        while (i < items.length) {
            const idx = i++;
            out[idx] = await fn(items[idx], idx);
        }
    });
    await Promise.all(workers);
    return out;
}

export async function fetchOpportunities(opts = {}) {
    const {
        keyword = '',
        agency = '',
        oppStatuses = DEFAULT_OPP_STATUSES,
        fundingCategories = [],
        maxResults = DEFAULT_MAX_RESULTS,
        sortBy = DEFAULT_SORT_BY,
        enrichDetails = true,
        requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
        sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
        signal: externalSignal,
    } = opts;

    const cap = clampInt(maxResults, DEFAULT_MAX_RESULTS, 1, 1000);
    const sourceCtl = new AbortController();
    const timer = setTimeout(() => {
        const err = new Error(`Grants.gov search timeout after ${sourceTimeoutMs}ms`);
        err.timedOut = true;
        sourceCtl.abort(err);
    }, Math.max(1000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));

    const signal = combineSignals([externalSignal, sourceCtl.signal]);
    const started = Date.now();
    const records = [];
    const pages = [];
    let hitCount = 0;
    let timedOut = false;
    let truncated = false;
    let error = null;
    let usedApiAgencyFilter = false;

    const searchOnce = async (startRecordNum, rows, agencies) => {
        const body = buildSearchBody({
            keyword,
            oppStatuses,
            fundingCategories,
            rows,
            startRecordNum,
            sortBy,
            agencies,
        });
        const data = await postJson(SEARCH_API, body, { timeoutMs: requestTimeoutMs, signal, retries: 2 });
        const payload = data?.data || {};
        const batch = Array.isArray(payload.oppHits) ? payload.oppHits : [];
        pages.push({ page: pages.length + 1, count: batch.length, startRecordNum, hitCount: payload.hitCount ?? null });
        return payload;
    };

    try {
        const tryApiAgency = Boolean(agency && looksLikeAgencyCode(agency));
        let agenciesParam = tryApiAgency ? agency : '';
        let start = 0;
        let first = await searchOnce(0, Math.min(MAX_ROWS_PER_PAGE, cap), agenciesParam);
        hitCount = Number(first.hitCount) || 0;

        // Parent department codes (HHS, USDA, DOE, ...) often return 0 from the API
        // even when matching child-agency opportunities exist. Fall back to client filter.
        if (tryApiAgency && hitCount === 0 && agency) {
            agenciesParam = '';
            first = await searchOnce(0, Math.min(MAX_ROWS_PER_PAGE, Math.max(cap, 100)), '');
            hitCount = Number(first.hitCount) || 0;
        } else if (tryApiAgency) {
            usedApiAgencyFilter = true;
        }

        const consume = (payload) => {
            const batch = Array.isArray(payload.oppHits) ? payload.oppHits : [];
            for (const hit of batch) {
                if (records.length >= cap) {
                    truncated = true;
                    return false;
                }
                const rec = normalizeHit(hit);
                if (!matchesAgency(rec, usedApiAgencyFilter ? '' : agency)) continue;
                records.push(rec);
                if (records.length >= cap) {
                    truncated = true;
                    return false;
                }
            }
            return batch.length > 0;
        };

        let keep = consume(first);
        start = (first.oppHits || []).length;
        // Paginate while we still need rows and the API has more.
        while (keep && records.length < cap && start < (hitCount || Infinity) && pages.length < 25) {
            const rows = Math.min(MAX_ROWS_PER_PAGE, Math.max(cap - records.length, usedApiAgencyFilter ? cap - records.length : 100));
            const payload = await searchOnce(start, Math.max(1, rows), agenciesParam);
            const batchLen = (payload.oppHits || []).length;
            keep = consume(payload);
            if (!batchLen) break;
            start += batchLen;
        }
        if (records.length >= cap) truncated = true;
        if (hitCount && records.length < cap && start < hitCount && pages.length >= 25) truncated = true;

        if (enrichDetails && records.length) {
            const details = await mapWithConcurrency(records, 8, async (rec) => {
                if (signal?.aborted) return rec;
                try {
                    const data = await postJson(
                        FETCH_OPP_API,
                        { opportunityId: rec.opportunityId },
                        { timeoutMs: requestTimeoutMs, signal, retries: 1 },
                    );
                    return mergeDetail(rec, data?.data);
                } catch (err) {
                    return rec;
                }
            });
            for (let i = 0; i < records.length; i++) records[i] = details[i] || records[i];
        }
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
        source: 'grants.gov',
        records,
        pages: pages.length,
        fetched: records.length,
        hitCount,
        timedOut,
        truncated,
        error,
        usedApiAgencyFilter,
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
        `Searching Grants.gov (statuses=${input.oppStatuses.join('|')}, keyword=${input.keyword || '(none)'}, agency=${input.agency || '(any)'}, categories=${input.fundingCategories.join('|') || '(any)'}, maxResults=${input.maxResults}).`,
    );

    const result = await fetchOpportunities(input);
    if (result.error) log.warning(`Search ended early: ${result.error}`);
    log.info(
        `Grants.gov returned ${result.fetched} records from ${result.pages} page(s), hitCount=${result.hitCount}, ${result.ms}ms (timedOut=${result.timedOut}, truncated=${result.truncated}).`,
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
        keyword: input.keyword || null,
        agency: input.agency || null,
        oppStatuses: input.oppStatuses,
        fundingCategories: input.fundingCategories,
        hitCount: result.hitCount,
        pages: result.pages,
        fetchMs: result.ms,
        timedOut: result.timedOut,
        truncated: result.truncated,
        fetchError: result.error || null,
        opportunitiesOutput: pushed,
        chargeLimitHit,
        source: result.source,
    };
    await Actor.setValue('OUTPUT', summary);
    log.info(`Done. Output ${pushed} grant opportunit${pushed === 1 ? 'y' : 'ies'}.`);
    await Actor.exit();
    return summary;
}

if (isMainModule()) {
    await run();
}
