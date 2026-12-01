import assert from 'node:assert/strict';
import http from 'node:http';
import { toNumberOrNull, protocolUrl, yieldUrl, normalizeProtocol, normalizeYield, normalizeMany } from '../src/normalize.js';
import { matchesFilters, applyFilters, mergeAndCap, chainMatches, sortByTvl } from '../src/filter.js';
import { getJson, normalizeMode, PROTOCOLS_URL, YIELDS_URL, UA } from '../src/sources.js';

let n = 0;
const t = (name, fn) => {
    const r = fn();
    if (r && typeof r.then === 'function') return r.then(() => { n++; console.log('ok -', name); });
    n++; console.log('ok -', name);
};

t('toNumberOrNull and URL helpers', () => {
    assert.equal(toNumberOrNull('1.5'), 1.5);
    assert.equal(toNumberOrNull(''), null);
    assert.equal(protocolUrl({ slug: 'lido' }), 'https://defillama.com/protocol/lido');
    assert.equal(protocolUrl({ url: 'https://lido.fi' }), 'https://lido.fi');
    assert.equal(yieldUrl({ pool: 'abc' }), 'https://defillama.com/yields/pool/abc');
});
t('normalizeProtocol flattens official payload', () => {
    const rec = normalizeProtocol({
        name: 'Lido', symbol: 'LDO', category: 'Liquid Staking', chain: 'Ethereum',
        chains: ['Ethereum', 'Solana'], tvl: 16417247773, change_1d: 0.5, change_7d: -1.2,
        slug: 'lido', url: 'https://lido.fi', description: 'Liquid staking',
    });
    assert.equal(rec.type, 'protocol');
    assert.equal(rec.tvlUsd, 16417247773);
    assert.equal(rec.change1d, 0.5);
    assert.equal(rec.change7d, -1.2);
    assert.equal(rec.apy, null);
    assert.deepEqual(rec.chains, ['Ethereum', 'Solana']);
    assert.equal(rec.source, 'defillama');
});
t('normalizeYield flattens official payload without prediction fields', () => {
    const rec = normalizeYield({
        chain: 'Ethereum', project: 'lido', symbol: 'STETH', tvlUsd: 1000,
        apy: 2.28, apyBase: 2.28, apyReward: null, apyPct1D: 0.03, apyPct7D: -0.8,
        pool: '747c1d2a-c668-4682-b9f9-296708a3dd90', exposure: 'single',
        predictions: { predictedClass: 'Stable/Up' },
    });
    assert.equal(rec.type, 'yield');
    assert.equal(rec.name, 'lido / STETH / Ethereum');
    assert.equal(rec.apy, 2.28);
    assert.equal(rec.change1d, 0.03);
    assert.equal(rec.tvlUsd, 1000);
    assert.equal(rec.predictions, undefined);
});
t('normalizeMany drops nameless and duplicate slugs', () => {
    const out = normalizeMany({
        protocols: [{ name: 'Lido', slug: 'lido', tvl: 1 }, { name: 'Lido', slug: 'lido', tvl: 2 }, { name: '' }],
        yields: [],
    });
    assert.equal(out.length, 1);
});
t('normalizeMode defaults to protocols', () => {
    assert.equal(normalizeMode(''), 'protocols');
    assert.equal(normalizeMode('yields'), 'yields');
    assert.equal(normalizeMode('both'), 'both');
    assert.equal(normalizeMode('pools'), 'yields');
});
t('chain, category, minTvl, and keyword filters', () => {
    const rec = normalizeProtocol({ name: 'Lido', symbol: 'LDO', category: 'Liquid Staking', chains: ['Ethereum', 'Solana'], tvl: 1000, slug: 'lido' });
    assert.equal(chainMatches(rec, 'ethereum'), true);
    assert.equal(chainMatches(rec, 'Bitcoin'), false);
    assert.equal(matchesFilters(rec, { category: 'liquid staking' }), true);
    assert.equal(matchesFilters(rec, { category: 'DEX' }), false);
    assert.equal(matchesFilters(rec, { minTvlUsd: 1000 }), true);
    assert.equal(matchesFilters(rec, { minTvlUsd: 1001 }), false);
    assert.equal(matchesFilters(rec, { keyword: 'lido' }), true);
    assert.equal(matchesFilters(rec, { keyword: 'zzzz' }), false);
});
t('sortByTvl puts missing TVL last and higher first', () => {
    const a = { name: 'a', tvlUsd: 10 };
    const b = { name: 'b', tvlUsd: 50 };
    const c = { name: 'c', tvlUsd: null };
    assert.deepEqual(sortByTvl([a, c, b]).map((x) => x.name), ['b', 'a', 'c']);
});
t('mergeAndCap both-mode splits and default maxResults is 50', () => {
    const protocols = Array.from({ length: 40 }, (_, i) => ({ type: 'protocol', name: `p${i}`, tvlUsd: 100 - i }));
    const yields = Array.from({ length: 40 }, (_, i) => ({ type: 'yield', name: `y${i}`, tvlUsd: 80 - i }));
    const merged = mergeAndCap({ protocols, yields, mode: 'both', maxResults: 50 });
    assert.equal(merged.items.length, 50);
    assert.equal(merged.items.filter((x) => x.type === 'protocol').length, 25);
    assert.equal(merged.items.filter((x) => x.type === 'yield').length, 25);
    const moreP = Array.from({ length: 80 }, (_, i) => ({ type: 'protocol', name: `p${i}`, tvlUsd: 100 - i }));
    const only = applyFilters({ protocols: moreP, yields, mode: 'protocols' });
    assert.equal(only.items.length, 50);
    assert.equal(only.truncated, true);
    assert.ok(only.items.every((x) => x.type === 'protocol'));
});
t('official endpoints and UA are set', () => {
    assert.equal(PROTOCOLS_URL, 'https://api.llama.fi/protocols');
    assert.equal(YIELDS_URL, 'https://yields.llama.fi/pools');
    assert.match(UA, /defillama-protocol-radar\/1\.1/);
});

function listen(handler) {
    return new Promise((resolve) => {
        const server = http.createServer(handler);
        server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
    });
}
const asyncTests = async () => {
    await t('getJson returns JSON on 200', async () => {
        const { server, url } = await listen((_req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); });
        try { assert.deepEqual(await getJson(url, { retries: 0, timeoutMs: 2000 }), { ok: true }); } finally { server.close(); }
    });
    await t('getJson honors AbortController per-request timeout', async () => {
        const { server, url } = await listen((_req, res) => { setTimeout(() => { res.writeHead(200); res.end('{}'); }, 4000); });
        const t0 = Date.now();
        try {
            let threw = null;
            try { await getJson(url, { retries: 0, timeoutMs: 200 }); } catch (err) { threw = err; }
            assert.ok(threw);
            assert.ok(Date.now() - t0 < 2000);
        } finally { server.close(); }
    });
    await t('getJson honors an outer AbortController so nothing can hang', async () => {
        const { server, url } = await listen((_req, res) => { setTimeout(() => { res.writeHead(200); res.end('{}'); }, 4000); });
        const t0 = Date.now();
        try {
            let threw = null;
            try { await getJson(url, { retries: 0, timeoutMs: 5000, signal: AbortSignal.timeout(200) }); } catch (err) { threw = err; }
            assert.ok(threw);
            assert.ok(Date.now() - t0 < 2000);
        } finally { server.close(); }
    });
    await t('getJson fatal 404 does not retry forever', async () => {
        let hits = 0;
        const { server, url } = await listen((_req, res) => { hits++; res.writeHead(404); res.end('{}'); });
        try {
            let threw = null;
            try { await getJson(url, { retries: 3, timeoutMs: 2000 }); } catch (e) { threw = e; }
            assert.ok(threw);
            assert.match(threw.message, /HTTP 404/);
            assert.equal(hits, 1);
        } finally { server.close(); }
    });
    console.log(`\n${n} unit tests passed`);
};
await asyncTests();
