export const SOURCE_ID = 'defillama';

export function toNumberOrNull(value) {
    if (value == null || value === '') return null;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
}

export function protocolUrl(raw = {}) {
    if (raw.url) return String(raw.url);
    if (raw.slug) return `https://defillama.com/protocol/${raw.slug}`;
    return 'https://defillama.com/';
}

export function yieldUrl(raw = {}) {
    if (raw.pool) return `https://defillama.com/yields/pool/${raw.pool}`;
    if (raw.project) return `https://defillama.com/protocol/${raw.project}`;
    return 'https://defillama.com/yields';
}

export function normalizeProtocol(raw = {}) {
    const name = String(raw.name || '').trim();
    if (!name) return null;
    const chains = Array.isArray(raw.chains) ? raw.chains.filter(Boolean) : (raw.chain ? [raw.chain] : []);
    return {
        type: 'protocol',
        name,
        symbol: raw.symbol || '',
        category: raw.category || '',
        chain: raw.chain || chains[0] || '',
        chains,
        tvlUsd: toNumberOrNull(raw.tvl),
        change1d: toNumberOrNull(raw.change_1d),
        change7d: toNumberOrNull(raw.change_7d),
        apy: null,
        apyBase: null,
        apyReward: null,
        slug: raw.slug || '',
        url: protocolUrl(raw),
        description: String(raw.description || '').trim(),
        source: SOURCE_ID,
    };
}

export function normalizeYield(raw = {}) {
    const project = String(raw.project || '').trim();
    const symbol = String(raw.symbol || '').trim();
    const chain = String(raw.chain || '').trim();
    const name = [project, symbol, chain].filter(Boolean).join(' / ') || raw.pool || '';
    if (!name) return null;
    return {
        type: 'yield',
        name,
        symbol,
        category: raw.exposure || '',
        chain,
        chains: chain ? [chain] : [],
        tvlUsd: toNumberOrNull(raw.tvlUsd),
        change1d: toNumberOrNull(raw.apyPct1D),
        change7d: toNumberOrNull(raw.apyPct7D),
        apy: toNumberOrNull(raw.apy),
        apyBase: toNumberOrNull(raw.apyBase),
        apyReward: toNumberOrNull(raw.apyReward),
        project,
        poolId: raw.pool || '',
        stablecoin: Boolean(raw.stablecoin),
        slug: project,
        url: yieldUrl(raw),
        description: '',
        source: SOURCE_ID,
    };
}

export function normalizeMany({ protocols = [], yields = [] } = {}) {
    const out = [];
    const seen = new Set();
    const push = (rec) => {
        if (!rec || !rec.name) return;
        const key = rec.type === 'yield' ? `yield:${rec.poolId || rec.name}` : `protocol:${rec.slug || rec.name}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push(rec);
    };
    for (const p of protocols || []) push(normalizeProtocol(p));
    for (const y of yields || []) push(normalizeYield(y));
    return out;
}
