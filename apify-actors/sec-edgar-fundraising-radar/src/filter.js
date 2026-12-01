export function isFormDType(formType) {
    return /^(D|D\/A)$/i.test(String(formType || '').trim());
}

export function is8kType(formType) {
    return /^8-K(\/A)?$/i.test(String(formType || '').trim());
}

export function normalizeMode(value) {
    const s = String(value || 'both').trim().toLowerCase();
    if (s === 'form_d' || s === 'd') return 'form_d';
    if (s === '8k' || s === '8-k') return '8k';
    if (s === 'both') return 'both';
    return 'both';
}

function haystack(item) {
    return [
        item.companyName,
        item.cik,
        item.formType,
        item.accessionNumber,
        item.summary,
        item.title,
        ...(item.items || []),
        ...(item.itemCodes || []),
    ].join(' ').toLowerCase();
}

export function matchesFilters(item, { keyword = '' } = {}) {
    if (!item) return false;
    const kw = String(keyword || '').trim().toLowerCase();
    if (kw && !haystack(item).includes(kw)) return false;
    return true;
}

export function mergeAndCap({ formD = [], form8k = [], mode = 'both', maxResults = 50 } = {}) {
    const cap = Math.max(1, Math.min(500, Number(maxResults) || 50));
    const m = normalizeMode(mode);
    if (m === 'form_d') return { items: formD.slice(0, cap), truncated: formD.length > cap };
    if (m === '8k') return { items: form8k.slice(0, cap), truncated: form8k.length > cap };
    const dN = Math.min(formD.length, Math.ceil(cap / 2));
    const kN = Math.min(form8k.length, cap - dN);
    const leftover = cap - dN - kN;
    const extraD = leftover > 0 ? formD.slice(dN, dN + leftover) : [];
    const extraK = leftover - extraD.length > 0 ? form8k.slice(kN, kN + (leftover - extraD.length)) : [];
    const items = [...formD.slice(0, dN), ...extraD, ...form8k.slice(0, kN), ...extraK];
    return { items, truncated: formD.length + form8k.length > items.length };
}

export function applyFilters({ formD = [], form8k = [], keyword = '', mode = 'both', maxResults = 50 } = {}) {
    // EDGAR type=D is a prefix match, so the official feed also includes DEFA14A / DFAN14A etc.
    const onlyD = (formD || []).filter((x) => isFormDType(x.formType));
    const only8k = (form8k || []).filter((x) => is8kType(x.formType));
    const d = onlyD.filter((x) => matchesFilters(x, { keyword }));
    const k = only8k.filter((x) => matchesFilters(x, { keyword }));
    const merged = mergeAndCap({ formD: d, form8k: k, mode, maxResults });
    return {
        matchedFormD: d.length,
        matched8k: k.length,
        truncated: merged.truncated,
        items: merged.items,
    };
}
