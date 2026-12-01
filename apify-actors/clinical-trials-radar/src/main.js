/**
 * Clinical Trials Radar
 * Official ClinicalTrials.gov v2 API (GET /api/v2/studies) — no API key, no HTML scraping.
 */
import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { pathToFileURL } from 'node:url';

export const SEARCH_API = 'https://clinicaltrials.gov/api/v2/studies';
export const STUDY_URL_PREFIX = 'https://clinicaltrials.gov/study/';
export const UA = 'clinical-trials-radar/1.1 (+https://apify.com; ClinicalTrials.gov v2 public API reader)';

export const DEFAULT_REQUEST_TIMEOUT_MS = 10000;
export const DEFAULT_SOURCE_TIMEOUT_MS = 20000;
export const DEFAULT_MAX_RESULTS = 50;
export const DEFAULT_STATUSES = ['RECRUITING'];
export const MAX_PAGE_SIZE = 1000;
export const DEFAULT_SORT = 'LastUpdatePostDate:desc';

export const VALID_STATUSES = Object.freeze([
    'RECRUITING',
    'NOT_YET_RECRUITING',
    'ENROLLING_BY_INVITATION',
    'ACTIVE_NOT_RECRUITING',
    'COMPLETED',
    'SUSPENDED',
    'TERMINATED',
    'WITHDRAWN',
    'AVAILABLE',
    'NO_LONGER_AVAILABLE',
    'TEMPORARILY_NOT_AVAILABLE',
    'APPROVED_FOR_MARKETING',
    'WITHHELD',
    'UNKNOWN',
]);

/** Official designModule.phases values plus the aggFilters=phase:N digit. */
export const PHASES = Object.freeze({
    EARLY_PHASE1: { agg: '0', label: 'Early Phase 1' },
    PHASE1: { agg: '1', label: 'Phase 1' },
    PHASE2: { agg: '2', label: 'Phase 2' },
    PHASE3: { agg: '3', label: 'Phase 3' },
    PHASE4: { agg: '4', label: 'Phase 4' },
});

export const COUNTRY_ALIASES = Object.freeze({
    us: 'United States',
    usa: 'United States',
    'u.s.': 'United States',
    'u.s.a.': 'United States',
    'united states of america': 'United States',
    uk: 'United Kingdom',
    'u.k.': 'United Kingdom',
    britain: 'United Kingdom',
    'great britain': 'United Kingdom',
    england: 'United Kingdom',
    'south korea': 'Korea, Republic of',
    korea: 'Korea, Republic of',
    'republic of korea': 'Korea, Republic of',
    'south korea, republic of': 'Korea, Republic of',
    vietnam: 'Viet Nam',
    'viet nam': 'Viet Nam',
    russia: 'Russian Federation',
    'russian federation': 'Russian Federation',
    iran: 'Iran, Islamic Republic of',
    taiwan: 'Taiwan',
    'czech republic': 'Czechia',
    czechia: 'Czechia',
});

/** Classic CT.gov field names keep the payload small but still nested under protocolSection. */
export const SEARCH_FIELDS = [
    'NCTId',
    'BriefTitle',
    'OverallStatus',
    'Phase',
    'EnrollmentCount',
    'StartDate',
    'CompletionDate',
    'LeadSponsorName',
    'LeadSponsorClass',
    'Condition',
    'InterventionName',
    'InterventionType',
    'LocationCountry',
    'LocationFacility',
].join(',');

export function clampInt(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function parseStatuses(raw) {
    let parts = [];
    if (raw == null || raw === '') {
        parts = [...DEFAULT_STATUSES];
    } else if (Array.isArray(raw)) {
        parts = raw;
    } else {
        parts = String(raw).split(/[|,]/);
    }
    const seen = new Set();
    const out = [];
    for (const p of parts) {
        const s = String(p || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
        if (!VALID_STATUSES.includes(s) || seen.has(s)) continue;
        seen.add(s);
        out.push(s);
    }
    return out.length ? out : [...DEFAULT_STATUSES];
}

export function normalizePhaseToken(token) {
    const raw = String(token || '').trim();
    if (!raw) return '';
    const s = raw.toUpperCase().replace(/[_\s-]+/g, '');
    const aliases = {
        0: 'EARLY_PHASE1',
        PHASE0: 'EARLY_PHASE1',
        EARLYPHASE1: 'EARLY_PHASE1',
        EARLYPHASEI: 'EARLY_PHASE1',
        1: 'PHASE1',
        PHASE1: 'PHASE1',
        PHASEI: 'PHASE1',
        2: 'PHASE2',
        PHASE2: 'PHASE2',
        PHASEII: 'PHASE2',
        3: 'PHASE3',
        PHASE3: 'PHASE3',
        PHASEIII: 'PHASE3',
        4: 'PHASE4',
        PHASE4: 'PHASE4',
        PHASEIV: 'PHASE4',
    };
    return aliases[s] || (Object.prototype.hasOwnProperty.call(PHASES, raw.toUpperCase().replace(/[\s-]+/g, '_')) ? raw.toUpperCase().replace(/[\s-]+/g, '_') : '');
}

export function parsePhases(raw) {
    const parts = Array.isArray(raw)
        ? raw
        : (raw == null || raw === '' ? [] : String(raw).split(/[|,]/));
    const seen = new Set();
    const out = [];
    for (const p of parts) {
        const token = normalizePhaseToken(p);
        if (!token || seen.has(token)) continue;
        seen.add(token);
        out.push(token);
    }
    return out;
}

export function phasesToAggFilters(phases) {
    const digits = [];
    const seen = new Set();
    for (const p of phases || []) {
        const agg = PHASES[p]?.agg;
        if (!agg || seen.has(agg)) continue;
        seen.add(agg);
        digits.push(agg);
    }
    return digits;
}

export function normalizeCountry(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const alias = COUNTRY_ALIASES[s.toLowerCase()];
    return alias || s;
}

export function applyDefaults(input = {}) {
    return {
        condition: String(input.condition ?? '').trim(),
        intervention: String(input.intervention ?? '').trim(),
        sponsor: String(input.sponsor ?? '').trim(),
        status: parseStatuses(input.status ?? input.statuses),
        phase: parsePhases(input.phase ?? input.phases),
        country: normalizeCountry(input.country),
        maxResults: clampInt(input.maxResults, DEFAULT_MAX_RESULTS, 1, 1000),
        sort: String(input.sort || DEFAULT_SORT).trim() || DEFAULT_SORT,
        requestTimeoutMs: clampInt(input.requestTimeoutMs, DEFAULT_REQUEST_TIMEOUT_MS, 3000, 30000),
        sourceTimeoutMs: clampInt(input.sourceTimeoutMs, DEFAULT_SOURCE_TIMEOUT_MS, 5000, 120000),
    };
}

export function buildSearchParams(opts = {}) {
    const params = new URLSearchParams();
    const pageSize = clampInt(opts.pageSize, 50, 1, MAX_PAGE_SIZE);
    params.set('pageSize', String(pageSize));
    params.set('countTotal', 'true');
    params.set('fields', SEARCH_FIELDS);
    const statuses = Array.isArray(opts.status) ? opts.status : parseStatuses(opts.status);
    if (statuses.length) params.set('filter.overallStatus', statuses.join(','));
    const condition = String(opts.condition || '').trim();
    if (condition) params.set('query.cond', condition);
    const intervention = String(opts.intervention || '').trim();
    if (intervention) params.set('query.intr', intervention);
    const sponsor = String(opts.sponsor || '').trim();
    if (sponsor) params.set('query.spons', sponsor);
    const country = normalizeCountry(opts.country);
    if (country) params.set('query.locn', country);
    const phases = Array.isArray(opts.phase) ? opts.phase : parsePhases(opts.phase);
    const aggs = phasesToAggFilters(phases);
    if (aggs.length === 1) {
        params.set('aggFilters', `phase:${aggs[0]}`);
    } else if (aggs.length > 1) {
        const term = aggs.map((d) => {
            const token = Object.keys(PHASES).find((k) => PHASES[k].agg === d);
            return `AREA[Phase]${token}`;
        }).join(' OR ');
        params.set('query.term', term);
    }
    if (opts.pageToken) params.set('pageToken', String(opts.pageToken));
    const sort = String(opts.sort || DEFAULT_SORT).trim();
    if (sort) params.set('sort', sort);
    return params;
}

export function buildSearchUrl(opts = {}) {
    return `${SEARCH_API}?${buildSearchParams(opts).toString()}`;
}

export function buildStudyUrl(nctId) {
    const id = String(nctId || '').trim();
    if (!id) return '';
    return `${STUDY_URL_PREFIX}${encodeURIComponent(id)}`;
}

export function normalizeStudy(study = {}) {
    const ps = study.protocolSection || {};
    const idm = ps.identificationModule || {};
    const sm = ps.statusModule || {};
    const dm = ps.designModule || {};
    const spm = ps.sponsorCollaboratorsModule || {};
    const cm = ps.conditionsModule || {};
    const am = ps.armsInterventionsModule || {};
    const loc = ps.contactsLocationsModule || {};
    const nctId = String(idm.nctId || '').trim();
    const locations = Array.isArray(loc.locations) ? loc.locations : [];
    const countries = [];
    const seen = new Set();
    for (const l of locations) {
        const c = String(l?.country || '').trim();
        if (!c || seen.has(c)) continue;
        seen.add(c);
        countries.push(c);
    }
    const interventions = [];
    for (const i of Array.isArray(am.interventions) ? am.interventions : []) {
        const name = String(i?.name || '').trim();
        if (name) interventions.push(name);
    }
    const phases = Array.isArray(dm.phases) ? dm.phases.map((p) => String(p)) : [];
    const enrollment = dm.enrollmentInfo?.count;
    return {
        nctId,
        briefTitle: String(idm.briefTitle || '').trim(),
        status: String(sm.overallStatus || '').trim(),
        phases,
        leadSponsor: String(spm.leadSponsor?.name || '').trim(),
        sponsorClass: String(spm.leadSponsor?.class || '').trim(),
        conditions: Array.isArray(cm.conditions) ? cm.conditions.map((c) => String(c)) : [],
        interventions,
        enrollmentCount: Number.isFinite(Number(enrollment)) ? Number(enrollment) : null,
        startDate: String(sm.startDateStruct?.date || '').trim(),
        completionDate: String(sm.completionDateStruct?.date || '').trim(),
        locationsCount: locations.length,
        countries,
        studyUrl: buildStudyUrl(nctId),
        source: 'clinicaltrials.gov',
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

export async function getJson(url, { retries = 2, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, signal } = {}) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
        const perReq = AbortSignal.timeout(timeoutMs);
        const combined = combineSignals([signal, perReq]);
        try {
            const res = await fetch(url, {
                method: 'GET',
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

export async function fetchStudies(opts = {}) {
    const {
        condition = '',
        intervention = '',
        sponsor = '',
        status = DEFAULT_STATUSES,
        phase = [],
        country = '',
        maxResults = DEFAULT_MAX_RESULTS,
        sort = DEFAULT_SORT,
        requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
        sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
        signal: externalSignal,
    } = opts;

    const cap = clampInt(maxResults, DEFAULT_MAX_RESULTS, 1, 1000);
    const sourceCtl = new AbortController();
    const timer = setTimeout(() => {
        const err = new Error(`ClinicalTrials.gov search timeout after ${sourceTimeoutMs}ms`);
        err.timedOut = true;
        sourceCtl.abort(err);
    }, Math.max(1000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));

    const signal = combineSignals([externalSignal, sourceCtl.signal]);
    const started = Date.now();
    const records = [];
    const pages = [];
    let totalCount = null;
    let timedOut = false;
    let truncated = false;
    let error = null;
    let pageToken = '';

    try {
        while (records.length < cap && pages.length < 15) {
            const pageSize = Math.min(MAX_PAGE_SIZE, cap - records.length);
            const url = buildSearchUrl({
                condition,
                intervention,
                sponsor,
                status,
                phase,
                country,
                sort,
                pageSize,
                pageToken: pageToken || undefined,
            });
            const data = await getJson(url, { timeoutMs: requestTimeoutMs, signal, retries: 2 });
            const batch = Array.isArray(data?.studies) ? data.studies : [];
            if (Number.isFinite(Number(data?.totalCount))) totalCount = Number(data.totalCount);
            pages.push({ page: pages.length + 1, count: batch.length, totalCount });
            for (const study of batch) {
                if (records.length >= cap) {
                    truncated = true;
                    break;
                }
                const rec = normalizeStudy(study);
                if (!rec.nctId) continue;
                records.push(rec);
            }
            pageToken = data?.nextPageToken || '';
            if (!batch.length || !pageToken) break;
            if (records.length >= cap) {
                truncated = true;
                break;
            }
        }
        if (totalCount && records.length < cap && pageToken) truncated = true;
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
        source: 'clinicaltrials.gov',
        records,
        pages: pages.length,
        fetched: records.length,
        totalCount,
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
        `Searching ClinicalTrials.gov (status=${input.status.join(',')}, condition=${input.condition || '(any)'}, intervention=${input.intervention || '(any)'}, sponsor=${input.sponsor || '(any)'}, phase=${input.phase.join(',') || '(any)'}, country=${input.country || '(any)'}, maxResults=${input.maxResults}).`,
    );

    const result = await fetchStudies(input);
    if (result.error) log.warning(`Search ended early: ${result.error}`);
    log.info(
        `ClinicalTrials.gov returned ${result.fetched} records from ${result.pages} page(s), totalCount=${result.totalCount}, ${result.ms}ms (timedOut=${result.timedOut}, truncated=${result.truncated}).`,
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
        condition: input.condition || null,
        intervention: input.intervention || null,
        sponsor: input.sponsor || null,
        status: input.status,
        phase: input.phase,
        country: input.country || null,
        totalCount: result.totalCount,
        pages: result.pages,
        fetchMs: result.ms,
        timedOut: result.timedOut,
        truncated: result.truncated,
        fetchError: result.error || null,
        studiesOutput: pushed,
        chargeLimitHit,
        source: result.source,
    };
    await Actor.setValue('OUTPUT', summary);
    log.info(`Done. Output ${pushed} ${pushed === 1 ? 'study' : 'studies'}.`);
    await Actor.exit();
    return summary;
}

if (isMainModule()) {
    await run();
}
