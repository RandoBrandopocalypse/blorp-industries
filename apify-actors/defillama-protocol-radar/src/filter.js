import { normalizeMode } from './sources.js';

function haystack(rec) {
    return [
        rec.type, rec.name, rec.symbol, rec.category, rec.chain,
        rec.slug, rec.project, rec.description,
        ...(rec.chains || []),
    ].join(' ').toLowerCase();
}

export function chainMatches(rec, chain) {
    const want = String(chain || '').trim().toLowerCase();
    if (!want) return true;
    const names = [rec.chain, ...(rec.chains || [])].map((s) => String(s || '').toLowerCase()).filter(Boolean);
    return names.some((s) => s === want || s.replace(/\s+/g, '') === want.replace(/\s+/g, ''));
}

export function matchesFilters(rec, {
    chain = '',
    category = '',
    minTvlUsd = 0,
    keyword = '',
} = {}) {
    if (!rec) return false;
    if (!chainMatches(rec, chain)) return false;
    const cat = String(category || '').trim().toLowerCase();
    if (cat) {
        const have = String(rec.category || '').toLowerCase();
        const project = String(rec.project || rec.slug || '').toLowerCase();
        if (have !== cat && !have.includes(cat) && project !== cat) return false;
    }
    const min = Number(minTvlUsd);
    if (Number.isFinite(min) && min > 0) {
        if (rec.tvlUsd == null || rec.tvlUsd < min) return false;
    }
    const kw = String(keyword || '').trim().toLowerCase();
    if (kw && !haystack(rec).includes(kw)) return false;
    return true;
}

export function sortByTvl(records) {
    return [...(records || [])].sort((a, b) => {
        const ta = a.tvlUsd == null ? -1 : a.tvlUsd;
        const tb = b.tvlUsd == null ? -1 : b.tvlUsd;
        if (tb !== ta) return tb - ta;
        return String(a.name || '').localeCompare(String(b.name || ''));
    });
}

export function mergeAndCap({ protocols = [], yields = [], mode = 'protocols', maxResults = 50 } = {}) {
    const cap = Math.max(1, Math.min(500, Number(maxResults) || 50));
    const m = normalizeMode(mode);
    const p = sortByTvl(protocols);
    const y = sortByTvl(yields);
    if (m === 'protocols') return { items: p.slice(0, cap), truncated: p.length > cap };
    if (m === 'yields') return { items: y.slice(0, cap), truncated: y.length > cap };
    const pN = Math.min(p.length, Math.ceil(cap / 2));
    const yN = Math.min(y.length, cap - pN);
    const leftover = cap - pN - yN;
    const extraP = leftover > 0 ? p.slice(pN, pN + leftover) : [];
    const extraY = leftover - extraP.length > 0 ? y.slice(yN, yN + (leftover - extraP.length)) : [];
    const items = [...p.slice(0, pN), ...extraP, ...y.slice(0, yN), ...extraY];
    return { items, truncated: p.length + y.length > items.length };
}

export function applyFilters({ protocols = [], yields = [], filters = {}, mode = 'protocols', maxResults = 50 } = {}) {
    const p = (protocols || []).filter((r) => matchesFilters(r, filters));
    const y = (yields || []).filter((r) => matchesFilters(r, filters));
    const merged = mergeAndCap({ protocols: p, yields: y, mode, maxResults });
    return {
        matchedProtocols: p.length,
        matchedYields: y.length,
        truncated: merged.truncated,
        items: merged.items,
    };
}
