export function normalizeEntity(value) {
    return String(value || 'works').trim().toLowerCase() === 'funders' ? 'funders' : 'works';
}

function haystack(rec) {
    return [
        rec.title, rec.name, rec.doi, rec.id,
        ...(rec.authors || []),
        ...(rec.countries || []),
        ...(rec.funders || []),
        rec.description, rec.country,
    ].join(' ').toLowerCase();
}

export function matchesFilters(rec, {
    search = '',
    fromYear = 0,
    openAccessOnly = false,
    minCitations = 0,
} = {}) {
    if (!rec) return false;
    if (openAccessOnly && rec.entity === 'works' && !rec.isOpenAccess) return false;
    const year = Number(fromYear) || 0;
    if (year >= 1000 && rec.entity === 'works') {
        const y = Number(rec.publicationYear) || 0;
        if (y < year) return false;
    }
    const cites = Number(minCitations) || 0;
    if (cites > 0 && !(Number(rec.citedByCount) >= cites)) return false;
    const q = String(search || '').trim().toLowerCase();
    if (q && !haystack(rec).includes(q)) return false;
    return true;
}

export function applyFilters(records, filters = {}, { maxResults = 50 } = {}) {
    const matched = (records || []).filter((r) => matchesFilters(r, filters));
    const cap = Math.max(1, Math.min(200, Number(maxResults) || 50));
    return { matched: matched.length, truncated: matched.length > cap, items: matched.slice(0, cap) };
}
