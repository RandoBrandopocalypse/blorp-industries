// Pure filtering + dedup helpers (unit-tested in test/unit.test.js).
import { isExcludedJob } from './classify.js';

const norm = (s) => String(s || '').toLowerCase();

function termMatches(haystack, term) {
    const t = norm(term).trim();
    if (!t) return false;
    // Whole-word match for short terms (e.g. "ai", "ml", "tx") to avoid hits inside other words.
    if (t.length <= 3) return new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(haystack);
    return haystack.includes(t);
}

// `job` must already be enriched (classify.js enrich()).
export function matchesFilters(job, f) {
    if (isExcludedJob(job, f.excludeCompanies)) return false; // user's optional excludeCompanies list

    const title = norm(job.title);
    const titleDept = `${title} ${norm(job.department)} ${norm(job.team)}`;
    const searchText = f.searchDescription ? `${titleDept} ${norm(job.description)}` : titleDept;

    if (f.keywords?.length && !f.keywords.some((k) => termMatches(searchText, k))) return false;
    if (f.excludeKeywords?.length && f.excludeKeywords.some((k) => termMatches(title, k))) return false;
    if (f.departments?.length && !f.departments.some((d) => termMatches(`${norm(job.department)} ${norm(job.team)}`, d))) return false;

    if (f.roleCategories?.length && !(job.roleCategories || []).some((c) => f.roleCategories.includes(c))) return false;

    // Location logic: locationContains (any) and/or remoteUS. When BOTH are set, a job passes if it
    // matches EITHER (e.g. "remote in the US, or in Austin/Texas").
    const locText = norm([job.location, ...(job.allLocations || [])].join(' | '));
    const locList = f.locationContains || [];
    const locHit = locList.length ? locList.some((l) => termMatches(locText, l)) : null;
    if (f.remoteUS && locList.length) {
        if (!job.isRemoteUS && !locHit) return false;
    } else if (f.remoteUS) {
        if (!job.isRemoteUS) return false;
    } else if (locList.length) {
        if (f.remoteOnly) { if (!job.isRemote || !locHit) return false; }
        else if (!locHit && !(f.includeRemote && job.isRemote)) return false;
    } else if (f.remoteOnly && !job.isRemote) {
        return false;
    }

    if (f.minSalaryUsd > 0) {
        if (job.salaryMaxUsd == null) { if (!f.includeJobsWithoutSalary) return false; }
        else if (job.salaryMaxUsd < f.minSalaryUsd) return false;
    }

    if (f.employmentTypes?.length && job.employmentType
        && !f.employmentTypes.some((e) => termMatches(norm(job.employmentType), e))) return false;

    if (f.postedWithinDays > 0) {
        if (!job.publishedAt) return false;
        const ageDays = (Date.now() - Date.parse(job.publishedAt)) / 86400000;
        if (!Number.isFinite(ageDays) || ageDays > f.postedWithinDays) return false;
    }
    return true;
}

// Keep the query string (many company career sites put the job id in it, e.g. ?gh_jid=123);
// drop only the fragment, tracking params, and a trailing slash.
export function canonicalUrl(u) {
    const s = String(u || '').trim();
    if (!s) return '';
    try {
        const x = new URL(s);
        x.hash = '';
        for (const k of [...x.searchParams.keys()]) if (/^(utm_|ref$|src$|source$|gh_src$|lever-source)/i.test(k)) x.searchParams.delete(k);
        x.searchParams.sort();
        return `${x.protocol}//${x.host.toLowerCase()}${x.pathname.replace(/\/$/, '')}${x.search}`;
    } catch { return s.toLowerCase().replace(/#.*$/, '').replace(/\/$/, ''); }
}

// Deterministic dedup: first by jobKey, then by applyUrl/url, then by company+title+location.
// Output order is stable: newest publishedAt first, ties broken by jobKey.
export function dedupe(jobs) {
    const byKey = new Set(); const byUrl = new Set(); const bySig = new Set(); const out = [];
    const sorted = [...jobs].sort((a, b) => (Date.parse(b.publishedAt || 0) || 0) - (Date.parse(a.publishedAt || 0) || 0) || String(a.jobKey).localeCompare(String(b.jobKey)));
    for (const j of sorted) {
        const url = canonicalUrl(j.url || j.applyUrl);
        const sig = `${norm(j.company)}|${norm(j.title).replace(/\s+/g, ' ').trim()}|${norm(j.location)}`;
        if (byKey.has(j.jobKey) || (url && byUrl.has(url)) || bySig.has(sig)) continue;
        byKey.add(j.jobKey); if (url) byUrl.add(url); bySig.add(sig); out.push(j);
    }
    return out;
}

// Diff: returns jobs whose jobKey is not in `seen`.
export function diffNew(jobs, seen) {
    return jobs.filter((j) => !Object.prototype.hasOwnProperty.call(seen, j.jobKey));
}

// Update seen-state. Boards that failed this run keep their old entries so an outage
// never causes a flood of "new" jobs on the next run. Entries unseen for `ttlDays` are pruned.
export function updateSeen(seen, allJobs, failedPrefixes, nowIso, ttlDays = 30) {
    const next = {};
    const nowMs = Date.parse(nowIso);
    for (const [key, v] of Object.entries(seen)) {
        const lastSeen = Date.parse(v.lastSeen || v.firstSeen || nowIso);
        const keepFailed = failedPrefixes.some((p) => key.startsWith(p));
        if (keepFailed || nowMs - lastSeen < ttlDays * 86400000) next[key] = v;
    }
    for (const j of allJobs) {
        next[j.jobKey] = { firstSeen: seen[j.jobKey]?.firstSeen || nowIso, lastSeen: nowIso };
    }
    return next;
}
