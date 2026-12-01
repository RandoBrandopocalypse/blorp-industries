import assert from 'node:assert/strict';
import http from 'node:http';
import {
    decodeEntities, rfc822ToIso, parsePypiTitle, normalizeNpm, normalizeNpmRegistryJson,
    normalizePypiRssItem, normalizePypiJson, normalizeCrate, normalizeCrateLookup, normalizeMany,
} from '../src/normalize.js';
import { matchesFilters, applyFilters, normalizeEcosystems, mergeAndCap } from '../src/filter.js';
import {
    getJson, getText, buildNpmSearchUrl, buildCratesUrl, parsePypiRss,
    npmPackageUrl, daysAgoIsoDate, NPM_SEARCH_URL, PYPI_RSS_URL, CRATES_API_URL, UA,
} from '../src/sources.js';

let n = 0;
const t = (name, fn) => {
    const r = fn();
    if (r && typeof r.then === 'function') return r.then(() => { n++; console.log('ok -', name); });
    n++; console.log('ok -', name);
};

t('parsePypiTitle and rfc822ToIso', () => {
    assert.deepEqual(parsePypiTitle('trajectory-sdk 0.11.5'), { name: 'trajectory-sdk', version: '0.11.5' });
    const iso = rfc822ToIso('Thu, 26 Nov 2026 17:47:31 GMT');
    assert.equal(iso, '2026-11-26T17:47:31.000Z');
    assert.equal(decodeEntities('A &amp; B'), 'A & B');
});
t('normalizeNpm flattens search objects', () => {
    const rec = normalizeNpm({
        package: {
            name: '@ai-sdk/provider-utils',
            version: '5.0.85',
            description: 'utils',
            date: '2026-11-26T04:34:21.551Z',
            links: { homepage: 'https://ai-sdk.dev/docs', npm: 'https://www.npmjs.com/package/@ai-sdk/provider-utils' },
        },
    });
    assert.equal(rec.ecosystem, 'npm');
    assert.equal(rec.name, '@ai-sdk/provider-utils');
    assert.equal(rec.version, '5.0.85');
    assert.equal(rec.packageUrl.includes('@ai-sdk/provider-utils'), true);
    assert.equal(rec.source, 'npm');
});
t('normalizePypiRssItem and normalizeCrate', () => {
    const p = normalizePypiRssItem({ title: 'ordo-harness 2.4.0', link: 'https://pypi.org/project/ordo-harness/2.4.0/', description: 'Filters noisy output', pubDate: 'Thu, 26 Nov 2026 17:47:31 GMT' });
    assert.equal(p.ecosystem, 'pypi');
    assert.equal(p.name, 'ordo-harness');
    assert.equal(p.version, '2.4.0');
    assert.equal(p.publishedAt, '2026-11-26T17:47:31.000Z');
    const c = normalizeCrate({ name: 'serde', newest_version: '1.0.0', description: 'serde', updated_at: '2026-11-26T17:47:32.470758Z', repository: 'https://github.com/serde-rs/serde' });
    assert.equal(c.ecosystem, 'crates');
    assert.equal(c.version, '1.0.0');
    assert.equal(c.packageUrl, 'https://crates.io/crates/serde');
});
t('normalizeNpmRegistryJson and normalizePypiJson and crate lookup', () => {
    const nRec = normalizeNpmRegistryJson({ name: 'left-pad', 'dist-tags': { latest: '1.3.0' }, versions: { '1.3.0': { description: 'pad', homepage: 'https://example.com' } }, time: { '1.3.0': '2018-04-13T00:00:00.000Z' } });
    assert.equal(nRec.version, '1.3.0');
    assert.equal(nRec.watched, true);
    const p = normalizePypiJson({ info: { name: 'requests', version: '2.34.2', summary: 'HTTP', package_url: 'https://pypi.org/project/requests/' }, urls: [{ upload_time_iso_8601: '2026-05-14T19:25:26.443000Z' }] });
    assert.equal(p.version, '2.34.2');
    assert.equal(p.publishedAt, '2026-05-14T19:25:26.443000Z');
    const c = normalizeCrateLookup({ crate: { name: 'serde', newest_version: '1.0.0' }, versions: [{ num: '1.0.0', created_at: '2026-01-01T00:00:00Z' }] });
    assert.equal(c.name, 'serde');
});
t('normalizeMany dedupes by ecosystem+name+version and keeps watchlist first-write', () => {
    const out = normalizeMany({
        npm: [{ package: { name: 'x', version: '1.0.0' } }, { package: { name: 'x', version: '1.0.0' } }],
        pypi: [],
        crates: [],
        watch: { npm: [{ json: { name: 'x', 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': {} } } }], pypi: [], crates: [] },
    });
    assert.equal(out.length, 1);
    assert.equal(out[0].watched, true);
});
t('normalizeEcosystems defaults to all three', () => {
    assert.deepEqual(normalizeEcosystems([]), ['npm', 'pypi', 'crates']);
    assert.deepEqual(normalizeEcosystems(['PyPI', 'crate']), ['pypi', 'crates']);
});
t('keyword and ecosystem filters', () => {
    const rec = normalizeCrate({ name: 'serde', newest_version: '1', description: 'serialization', updated_at: '2026-01-01T00:00:00Z' });
    assert.equal(matchesFilters(rec, { keyword: 'serial' }), true);
    assert.equal(matchesFilters(rec, { keyword: 'webpack' }), false);
    assert.equal(matchesFilters(rec, { ecosystems: ['npm'] }), false);
    assert.equal(matchesFilters(rec, { ecosystems: ['crates'] }), true);
});
t('mergeAndCap balances ecosystems and defaults to 50', () => {
    const recs = [
        ...Array.from({ length: 40 }, (_, i) => ({ ecosystem: 'npm', name: `n${i}`, version: '1', publishedAt: `2026-01-0${(i % 9) + 1}T00:00:00Z` })),
        ...Array.from({ length: 40 }, (_, i) => ({ ecosystem: 'pypi', name: `p${i}`, version: '1', publishedAt: `2026-02-0${(i % 9) + 1}T00:00:00Z` })),
        ...Array.from({ length: 40 }, (_, i) => ({ ecosystem: 'crates', name: `c${i}`, version: '1', publishedAt: `2026-03-0${(i % 9) + 1}T00:00:00Z` })),
    ];
    const merged = mergeAndCap(recs, { maxResults: 50 });
    assert.equal(merged.items.length, 50);
    const counts = Object.fromEntries(['npm', 'pypi', 'crates'].map((e) => [e, merged.items.filter((r) => r.ecosystem === e).length]));
    assert.ok(counts.npm >= 16 && counts.pypi >= 16 && counts.crates >= 16, JSON.stringify(counts));
    const cap50 = applyFilters(recs, { maxResults: 50 });
    assert.equal(cap50.items.length, 50);
    assert.equal(cap50.truncated, true);
});
t('URL builders use official endpoints', () => {
    const npm = new URL(buildNpmSearchUrl({ text: 'lint', size: 50 }));
    assert.equal(`${npm.origin}${npm.pathname}`, NPM_SEARCH_URL);
    assert.equal(npm.searchParams.get('text'), 'lint');
    assert.equal(npm.searchParams.get('size'), '50');
    const def = new URL(buildNpmSearchUrl({ text: '' }));
    assert.match(def.searchParams.get('text'), /^created:>\d{4}-\d{2}-\d{2}$/);
    const crates = new URL(buildCratesUrl({ query: 'serde', perPage: 30 }));
    assert.equal(`${crates.origin}${crates.pathname}`, CRATES_API_URL);
    assert.equal(crates.searchParams.get('sort'), 'recent-updates');
    assert.equal(crates.searchParams.get('q'), 'serde');
    assert.equal(npmPackageUrl('@scope/name'), 'https://registry.npmjs.org/@scope%2Fname');
    assert.equal(typeof daysAgoIsoDate(30), 'string');
    assert.equal(PYPI_RSS_URL, 'https://pypi.org/rss/updates.xml');
    assert.match(UA, /package-release-radar\/1\.1/);
});
t('parsePypiRss reads official-shaped items', () => {
    const xml = `<?xml version="1.0"?><rss><channel>
      <item><title>foo 1.2.3</title><link>https://pypi.org/project/foo/1.2.3/</link><description>A lib</description><pubDate>Thu, 26 Nov 2026 17:47:31 GMT</pubDate></item>
    </channel></rss>`;
    const items = parsePypiRss(xml);
    assert.equal(items.length, 1);
    assert.equal(items[0].title, 'foo 1.2.3');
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
    await t('getText returns RSS on 200', async () => {
        const { server, url } = await listen((_req, res) => { res.writeHead(200, { 'content-type': 'application/rss+xml' }); res.end('<rss/>'); });
        try { assert.equal(await getText(url, { retries: 0, timeoutMs: 2000 }), '<rss/>'); } finally { server.close(); }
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
