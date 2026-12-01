import { ECOSYSTEMS } from './sources.js';

export function normalizeEcosystems(values) {
    const list = Array.isArray(values) ? values : (values ? [values] : []);
    const out = [];
    const seen = new Set();
    for (const v of list) {
        const e = String(v || '').trim().toLowerCase();
        const mapped = e === 'crate' || e === 'crates.io' || e === 'cratesio' ? 'crates'
            : e === 'py' || e === 'pypi.org' || e === 'python' ? 'pypi'
                : e === 'node' || e === 'npmjs' || e === 'npmjs.org' ? 'npm'
                    : e;
        if (!ECOSYSTEMS.includes(mapped) || seen.has(mapped)) continue;
        seen.add(mapped);
        out.push(mapped);
    }
    return out.length ? out : [...ECOSYSTEMS];
}

function haystack(rec) {
    return [rec.ecosystem, rec.name, rec.version, rec.description, rec.packageUrl].join(' ').toLowerCase();
}

export function matchesFilters(rec, { keyword = '', ecosystems = [] } = {}) {
    if (!rec) return false;
    const ecos = normalizeEcosystems(ecosystems);
    if (ecos.length && !ecos.includes(rec.ecosystem)) return false;
    const kw = String(keyword || '').trim().toLowerCase();
    if (kw && !haystack(rec).includes(kw)) return false;
    return true;
}

export function sortByPublishedAt(records) {
    return [...(records || [])].sort((a, b) => {
        if (a.watched && !b.watched) return -1;
        if (!a.watched && b.watched) return 1;
        const da = Date.parse(a.publishedAt || '') || 0;
        const db = Date.parse(b.publishedAt || '') || 0;
        if (db !== da) return db - da;
        return String(a.name || '').localeCompare(String(b.name || ''));
    });
}

export function mergeAndCap(records, { maxResults = 50, ecosystems } = {}) {
    const cap = Math.max(1, Math.min(500, Number(maxResults) || 50));
    const ecos = normalizeEcosystems(ecosystems);
    const byEco = Object.fromEntries(ecos.map((e) => [e, []]));
    for (const rec of sortByPublishedAt(records)) {
        if (!byEco[rec.ecosystem]) continue;
        byEco[rec.ecosystem].push(rec);
    }
    // Balanced mix so default input is not dominated by one registry.
    const share = Math.ceil(cap / Math.max(1, ecos.length));
    const taken = [];
    const leftover = [];
    for (const e of ecos) {
        taken.push(...byEco[e].slice(0, share));
        leftover.push(...byEco[e].slice(share));
    }
    const items = [...taken];
    for (const rec of leftover) {
        if (items.length >= cap) break;
        items.push(rec);
    }
    return {
        items: items.slice(0, cap),
        truncated: (records || []).length > items.length,
    };
}

export function applyFilters(records, { keyword = '', ecosystems = [], maxResults = 50 } = {}) {
    const ecos = normalizeEcosystems(ecosystems);
    const matched = (records || []).filter((r) => matchesFilters(r, { keyword, ecosystems: ecos }));
    const merged = mergeAndCap(matched, { maxResults, ecosystems: ecos });
    return { matched: matched.length, truncated: merged.truncated, items: merged.items };
}
