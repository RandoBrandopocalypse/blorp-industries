export const SOURCE_ID = 'openrouter-models';

export function providerFromId(id = '') {
    const s = String(id || '').trim().replace(/^~/, '');
    if (!s) return '';
    const i = s.indexOf('/');
    return i > 0 ? s.slice(0, i) : s;
}

export function perTokenToPer1M(value) {
    if (value == null || value === '') return null;
    const n = typeof value === 'number' ? value : Number(String(value).trim());
    if (!Number.isFinite(n)) return null;
    // OpenRouter lists USD per token. Convert to USD per 1M tokens.
    // Round to 8 decimal places to kill float dirt without hiding sub-cent prices.
    return Math.round(n * 1e6 * 1e8) / 1e8;
}

export function toNumberOrNull(value) {
    if (value == null || value === '') return null;
    const n = typeof value === 'number' ? value : Number(String(value).trim());
    return Number.isFinite(n) ? n : null;
}

export function unixToIso(value) {
    const n = toNumberOrNull(value);
    if (n == null || n <= 0) return null;
    const ms = n > 1e12 ? n : n * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function unique(list) {
    return [...new Set((list || []).filter((x) => x != null && String(x).trim() !== '').map((x) => String(x)))];
}

export function listModalities(architecture = {}) {
    const arch = architecture || {};
    const input = Array.isArray(arch.input_modalities) ? arch.input_modalities : [];
    const output = Array.isArray(arch.output_modalities) ? arch.output_modalities : [];
    if (input.length || output.length) return { input: unique(input), output: unique(output) };
    // Fallback: parse "text+image->text"
    const modality = String(arch.modality || '');
    const [inRaw, outRaw] = modality.split('->');
    const split = (s) => unique(String(s || '').split('+').map((p) => p.trim()).filter(Boolean));
    return { input: split(inRaw), output: split(outRaw) };
}

export function isFreeModel({ id, pricing } = {}) {
    if (/:free\b/i.test(String(id || ''))) return true;
    const prompt = perTokenToPer1M(pricing?.prompt);
    const completion = perTokenToPer1M(pricing?.completion);
    return prompt === 0 && completion === 0;
}

export function openrouterUrl(id) {
    const clean = String(id || '').trim().replace(/^~/, '');
    return clean ? `https://openrouter.ai/${clean}` : 'https://openrouter.ai/models';
}

export function normalizeModel(raw = {}) {
    const id = String(raw.id || raw.canonical_slug || '').trim();
    const pricing = raw.pricing && typeof raw.pricing === 'object' ? raw.pricing : {};
    const arch = raw.architecture && typeof raw.architecture === 'object' ? raw.architecture : {};
    const top = raw.top_provider && typeof raw.top_provider === 'object' ? raw.top_provider : {};
    const params = Array.isArray(raw.supported_parameters) ? unique(raw.supported_parameters) : [];
    const mods = listModalities(arch);
    const promptPer1M = perTokenToPer1M(pricing.prompt);
    const completionPer1M = perTokenToPer1M(pricing.completion);
    const supportsTools = params.includes('tools');
    const supportsReasoning = params.includes('reasoning') || params.includes('include_reasoning') || params.includes('reasoning_effort') || Boolean(raw.reasoning);
    const rec = {
        id,
        canonicalSlug: raw.canonical_slug || id,
        name: raw.name || id,
        provider: providerFromId(id),
        description: raw.description || '',
        createdAt: unixToIso(raw.created),
        created: toNumberOrNull(raw.created),
        contextLength: toNumberOrNull(raw.context_length) ?? toNumberOrNull(top.context_length),
        maxCompletionTokens: toNumberOrNull(top.max_completion_tokens),
        inputPricePer1M: promptPer1M,
        outputPricePer1M: completionPer1M,
        cacheReadPricePer1M: perTokenToPer1M(pricing.input_cache_read),
        cacheWritePricePer1M: perTokenToPer1M(pricing.input_cache_write),
        imagePricePer1M: perTokenToPer1M(pricing.image),
        imageOutputPricePer1M: perTokenToPer1M(pricing.image_output),
        audioPricePer1M: perTokenToPer1M(pricing.audio),
        audioOutputPricePer1M: perTokenToPer1M(pricing.audio_output),
        webSearchPriceUsd: toNumberOrNull(pricing.web_search),
        isFree: isFreeModel({ id, pricing }),
        modality: arch.modality || (mods.input.length || mods.output.length ? `${mods.input.join('+')}->${mods.output.join('+')}` : ''),
        inputModalities: mods.input,
        outputModalities: mods.output,
        supportsTools,
        supportsReasoning,
        isModerated: Boolean(top.is_moderated),
        tokenizer: arch.tokenizer || '',
        supportedParameters: params,
        huggingFaceId: raw.hugging_face_id || '',
        knowledgeCutoff: raw.knowledge_cutoff || null,
        expirationDate: raw.expiration_date || null,
        openrouterUrl: openrouterUrl(id),
        source: SOURCE_ID,
    };
    return rec;
}

export function normalizeMany(raws) {
    const out = [];
    const seen = new Set();
    for (const raw of raws || []) {
        const rec = normalizeModel(raw);
        if (!rec.id) continue;
        if (seen.has(rec.id)) continue;
        seen.add(rec.id);
        out.push(rec);
    }
    return out;
}
