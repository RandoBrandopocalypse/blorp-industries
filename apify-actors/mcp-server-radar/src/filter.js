function escapeRe(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsTerm(text, term) {
    const t = String(term || '').trim();
    if (!t) return false;
    const hay = String(text || '');
    if (t.length <= 3) {
        const re = new RegExp(`\\b${escapeRe(t)}\\b`, 'i');
        return re.test(hay);
    }
    return hay.toLowerCase().includes(t.toLowerCase());
}

function blobOf(s, { includeDescription = true } = {}) {
    const parts = [s.name, s.title, s.publisher, s.installHint, ...(s.categories || [])];
    if (includeDescription) parts.push(s.description);
    return parts.filter(Boolean).join(' ');
}

function daysAgo(iso, days, now = Date.now()) {
    if (!iso) return false;
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return false;
    return (now - t) <= days * 86400000;
}

export function matchesFilters(s, f = {}) {
    if (!s?.name) return false;
    const status = (s.status || 'active').toLowerCase();
    if (status === 'deleted' && !f.includeDeleted) return false;
    if (status === 'deprecated' && !f.includeDeprecated) return false;

    if (Array.isArray(f.categories) && f.categories.length) {
        const have = new Set(s.categories || []);
        if (!f.categories.some((c) => have.has(c))) return false;
    }

    if (Array.isArray(f.transports) && f.transports.length) {
        const have = new Set(s.transports || []);
        if (!f.transports.some((t) => have.has(t))) return false;
    }

    if (f.deployment === 'remote' && !s.isRemote) return false;
    if (f.deployment === 'package' && !s.isPackage) return false;
    if (f.deployment === 'remote+package' && !(s.isRemote && s.isPackage)) return false;

    if (f.hasRepository && !s.repositoryUrl) return false;
    if (f.hasWebsite && !s.websiteUrl) return false;

    if (Array.isArray(f.publishers) && f.publishers.length) {
        const pub = String(s.publisher || '');
        if (!f.publishers.some((p) => containsTerm(pub, p))) return false;
    }

    const text = blobOf(s, { includeDescription: f.searchDescription !== false });
    if (Array.isArray(f.keywords) && f.keywords.length) {
        if (!f.keywords.some((k) => containsTerm(text, k))) return false;
    }
    if (Array.isArray(f.excludeKeywords) && f.excludeKeywords.length) {
        if (f.excludeKeywords.some((k) => containsTerm(text, k))) return false;
    }

    if (Number(f.updatedWithinDays) > 0 && !daysAgo(s.updatedAt, Number(f.updatedWithinDays))) return false;
    if (Number(f.publishedWithinDays) > 0 && !daysAgo(s.publishedAt, Number(f.publishedWithinDays))) return false;

    return true;
}

export function dedupe(servers) {
    const byKey = new Map();
    for (const s of servers || []) {
        if (!s?.serverKey) continue;
        if (!byKey.has(s.serverKey)) byKey.set(s.serverKey, s);
    }
    return [...byKey.values()].sort((a, b) => {
        const ta = Date.parse(a.updatedAt || a.publishedAt || 0) || 0;
        const tb = Date.parse(b.updatedAt || b.publishedAt || 0) || 0;
        if (tb !== ta) return tb - ta;
        return String(a.serverKey).localeCompare(String(b.serverKey));
    });
}

export function diffNew(servers, seen = {}, { includeUpdated = false } = {}) {
    return (servers || []).filter((s) => {
        const prev = seen[s.serverKey];
        if (!prev) return true;
        if (!includeUpdated) return false;
        const prevUpdated = prev.updatedAt || '';
        return Boolean(s.updatedAt && s.updatedAt > prevUpdated);
    });
}

// Only prune keys when the scan finished (no timeout, not truncated mid-catalog).
// Otherwise a partial page would make surviving servers look "new" on the next run.
export function updateSeen(seen, servers, { nowIso, scanComplete = false } = {}) {
    const next = scanComplete ? {} : { ...seen };
    if (scanComplete) {
        for (const [key, val] of Object.entries(seen || {})) {
            // keep recently seen keys in case a server was temporarily unpublished
            if (val?.lastSeen && Date.parse(val.lastSeen) > Date.parse(nowIso) - 30 * 86400000) {
                next[key] = val;
            }
        }
    }
    for (const s of servers || []) {
        if (!s.serverKey) continue;
        const prev = seen?.[s.serverKey] || next[s.serverKey];
        next[s.serverKey] = {
            firstSeen: prev?.firstSeen || nowIso,
            lastSeen: nowIso,
            updatedAt: s.updatedAt || prev?.updatedAt || nowIso,
        };
    }
    return next;
}
