export function normalizeMode(value) {
    const s = String(value || 'both').trim().toLowerCase();
    if (s === 'who_is_hiring' || s === 'show_hn' || s === 'both') return s;
    return 'both';
}

function haystack(item) {
    return [
        item.title,
        item.company,
        item.role,
        item.headline,
        item.author,
        item.domain,
        item.productUrl,
        item.applyUrl,
        item.text,
        item.storyText,
        ...(item.locations || []),
        ...(item.contactEmails || []),
    ].join(' ').toLowerCase();
}

function keywordList(keywords) {
    if (Array.isArray(keywords)) return keywords.map((k) => String(k || '').trim().toLowerCase()).filter(Boolean);
    const s = String(keywords || '').trim();
    if (!s) return [];
    return s.split(/[,;]+/).map((k) => k.trim().toLowerCase()).filter(Boolean);
}

export function matchesFilters(item, {
    keywords = [],
    remoteOnly = false,
    minPoints = 0,
} = {}) {
    if (!item) return false;
    if (remoteOnly && item.type === 'who_is_hiring' && !item.remote) return false;
    // remoteOnly does not drop Show HN launches; they are not job posts.
    const min = Number(minPoints) || 0;
    if (min > 0 && item.type === 'show_hn' && !(Number(item.points) >= min)) return false;
    const kws = keywordList(keywords);
    if (!kws.length) return true;
    const hay = haystack(item);
    return kws.some((k) => hay.includes(k));
}

export function mergeAndCap({ jobs = [], launches = [], mode = 'both', maxResults = 50 } = {}) {
    const cap = Math.max(1, Math.min(2000, Number(maxResults) || 50));
    const m = normalizeMode(mode);
    if (m === 'who_is_hiring') {
        return { items: jobs.slice(0, cap), truncated: jobs.length > cap };
    }
    if (m === 'show_hn') {
        return { items: launches.slice(0, cap), truncated: launches.length > cap };
    }
    // both: keep a balanced mix so default input is not 50 Show HN posts and zero jobs.
    const jobsN = Math.min(jobs.length, Math.ceil(cap / 2));
    const showN = Math.min(launches.length, cap - jobsN);
    const leftover = cap - jobsN - showN;
    const extraJobs = leftover > 0 ? jobs.slice(jobsN, jobsN + leftover) : [];
    const extraShow = leftover - extraJobs.length > 0 ? launches.slice(showN, showN + (leftover - extraJobs.length)) : [];
    const items = [...jobs.slice(0, jobsN), ...extraJobs, ...launches.slice(0, showN), ...extraShow];
    return {
        items,
        truncated: jobs.length + launches.length > items.length,
    };
}

export function applyLeadFilters({ jobs = [], launches = [], filters = {}, mode = 'both', maxResults = 50 } = {}) {
    const matchedJobs = (jobs || []).filter((j) => matchesFilters(j, filters));
    const matchedLaunches = (launches || []).filter((s) => matchesFilters(s, filters));
    const merged = mergeAndCap({ jobs: matchedJobs, launches: matchedLaunches, mode, maxResults });
    return {
        matchedJobs: matchedJobs.length,
        matchedLaunches: matchedLaunches.length,
        truncated: merged.truncated,
        items: merged.items,
    };
}
