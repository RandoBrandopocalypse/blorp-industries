const SORTS = new Set(['newest', 'cheapest_input', 'cheapest_output', 'largest_context']);

export function normalizeSortBy(value) {
    const s = String(value || 'newest').trim().toLowerCase();
    return SORTS.has(s) ? s : 'newest';
}

function haystack(model) {
    return [
        model.id,
        model.name,
        model.provider,
        model.description,
        model.huggingFaceId,
        model.canonicalSlug,
        ...(model.inputModalities || []),
        ...(model.outputModalities || []),
    ].join(' ').toLowerCase();
}

function supportsModality(model, modality) {
    const m = String(modality || '').trim().toLowerCase();
    if (!m) return true;
    if (m === 'tools') return Boolean(model.supportsTools);
    const input = (model.inputModalities || []).map((x) => String(x).toLowerCase());
    const output = (model.outputModalities || []).map((x) => String(x).toLowerCase());
    return input.includes(m) || output.includes(m) || String(model.modality || '').toLowerCase().includes(m);
}

function providerMatches(model, provider) {
    const want = String(provider || '').trim().toLowerCase();
    if (!want) return true;
    const parts = want.split(/[,;]+/).map((p) => p.trim()).filter(Boolean);
    const have = String(model.provider || '').toLowerCase();
    const id = String(model.id || '').toLowerCase();
    return parts.some((p) => have === p || have.startsWith(`${p}-`) || id.startsWith(`${p}/`) || id.startsWith(`~${p}/`));
}

export function matchesFilters(model, {
    provider = '',
    keyword = '',
    minContextLength = 0,
    maxContextLength = 0,
    maxInputPricePer1M = null,
    maxOutputPricePer1M = null,
    modality = '',
    freeOnly = false,
} = {}) {
    if (!model) return false;
    if (freeOnly && !model.isFree) return false;
    if (!providerMatches(model, provider)) return false;
    const kw = String(keyword || '').trim().toLowerCase();
    if (kw && !haystack(model).includes(kw)) return false;
    const minCtx = Number(minContextLength) || 0;
    const maxCtx = Number(maxContextLength) || 0;
    const ctx = model.contextLength;
    if (minCtx > 0 && !(typeof ctx === 'number' && ctx >= minCtx)) return false;
    if (maxCtx > 0 && !(typeof ctx === 'number' && ctx <= maxCtx)) return false;
    if (maxInputPricePer1M != null && maxInputPricePer1M !== '' && Number.isFinite(Number(maxInputPricePer1M))) {
        if (model.inputPricePer1M == null || model.inputPricePer1M > Number(maxInputPricePer1M)) return false;
    }
    if (maxOutputPricePer1M != null && maxOutputPricePer1M !== '' && Number.isFinite(Number(maxOutputPricePer1M))) {
        if (model.outputPricePer1M == null || model.outputPricePer1M > Number(maxOutputPricePer1M)) return false;
    }
    if (modality && !supportsModality(model, modality)) return false;
    return true;
}

function priceKey(value, missingLast) {
    if (value == null || !Number.isFinite(value)) return missingLast ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
    return value;
}

export function sortModels(models, sortBy = 'newest') {
    const key = normalizeSortBy(sortBy);
    const copy = [...(models || [])];
    copy.sort((a, b) => {
        let cmp = 0;
        if (key === 'cheapest_input') cmp = priceKey(a.inputPricePer1M, true) - priceKey(b.inputPricePer1M, true);
        else if (key === 'cheapest_output') cmp = priceKey(a.outputPricePer1M, true) - priceKey(b.outputPricePer1M, true);
        else if (key === 'largest_context') cmp = (b.contextLength || 0) - (a.contextLength || 0);
        else cmp = (b.created || 0) - (a.created || 0);
        if (cmp !== 0) return cmp;
        return String(a.id || '').localeCompare(String(b.id || ''));
    });
    return copy;
}

export function applyFilters(models, filters = {}, { sortBy = 'newest', maxResults = 100 } = {}) {
    const matched = (models || []).filter((m) => matchesFilters(m, filters));
    const sorted = sortModels(matched, sortBy);
    const cap = Math.max(1, Math.min(5000, Number(maxResults) || 100));
    return {
        matched: matched.length,
        truncated: sorted.length > cap,
        models: sorted.slice(0, cap),
    };
}
