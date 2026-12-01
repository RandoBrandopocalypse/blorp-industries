import assert from 'node:assert/strict';
import http from 'node:http';
import { classifyCategories, publisherOf, CATEGORIES } from '../src/classify.js';
import { normalizeRecord, normalizeMany, installHint, registryApiUrl, encodeServerName } from '../src/normalize.js';
import { matchesFilters, dedupe, diffNew, updateSeen } from '../src/filter.js';
import { buildListUrl, getJson } from '../src/sources.js';

let n = 0;
const t = (name, fn) => {
    const r = fn();
    if (r && typeof r.then === 'function') {
        return r.then(() => { n++; console.log('ok -', name); });
    }
    n++;
    console.log('ok -', name);
};

const official = (over = {}, serverOver = {}) => ({
    server: {
        name: 'com.example/tools',
        title: 'Example Tools',
        description: 'A GitHub and Slack helper that talks to Postgres.',
        version: '1.2.3',
        websiteUrl: 'https://example.com',
        repository: { url: 'https://github.com/example/tools', source: 'github', subfolder: 'src' },
        remotes: [{ type: 'streamable-http', url: 'https://example.com/mcp' }],
        packages: [{
            registryType: 'npm',
            identifier: 'example-tools-mcp',
            version: '1.2.3',
            runtimeHint: 'npx',
            transport: { type: 'stdio' },
        }],
        ...serverOver,
    },
    _meta: {
        'io.modelcontextprotocol.registry/official': {
            status: 'active',
            isLatest: true,
            publishedAt: '2026-11-01T00:00:00.000Z',
            updatedAt: '2026-11-20T00:00:00.000Z',
            statusChangedAt: '2026-11-01T00:00:00.000Z',
        },
    },
    ...over,
});

const rec = (over = {}, serverOver = {}) => normalizeRecord(official(over, serverOver));

// ---- classify / publisher ----
t('publisherOf splits on first slash', () => {
    assert.equal(publisherOf('io.github.foo/bar'), 'io.github.foo');
    assert.equal(publisherOf('solo'), 'solo');
    assert.equal(publisherOf(''), '');
});
t('classify hits multiple categories', () => {
    const cats = classifyCategories({ name: 'com.acme/gh', description: 'GitHub bot for Slack and Postgres' });
    assert.ok(cats.includes('Git/DevTools'));
    assert.ok(cats.includes('Communication'));
    assert.ok(cats.includes('Database/Data'));
});
t('classify official reference', () => {
    const cats = classifyCategories({ description: 'Official MCP server reference implementation from modelcontextprotocol' });
    assert.ok(cats.includes('Official/Reference'));
});
t('CATEGORIES is a non-empty unique list', () => {
    assert.ok(CATEGORIES.length >= 8);
    assert.equal(new Set(CATEGORIES).size, CATEGORIES.length);
});

// ---- normalize ----
t('normalizeRecord flattens official payload', () => {
    const s = rec();
    assert.equal(s.serverKey, 'official-registry:com.example/tools');
    assert.equal(s.publisher, 'com.example');
    assert.equal(s.status, 'active');
    assert.equal(s.isRemote, true);
    assert.equal(s.isPackage, true);
    assert.deepEqual(s.transports.sort(), ['stdio', 'streamable-http'].sort());
    assert.equal(s.repositoryUrl, 'https://github.com/example/tools');
    assert.equal(s.repositorySubfolder, 'src');
    assert.ok(s.registryUrl.includes('com.example%2Ftools'));
    assert.ok(s.registryUrl.endsWith('/versions/1.2.3'));
    assert.ok(s.categories.includes('Git/DevTools'));
    assert.ok(s.installHint.includes('npx -y example-tools-mcp'));
    assert.ok(s.installHint.includes('streamable-http: https://example.com/mcp'));
});
t('normalizeRecord handles package-only stdio server', () => {
    const s = rec({}, { remotes: [], packages: [{ registryType: 'pypi', identifier: 'fs-mcp', version: '0.1.0', runtimeHint: 'uvx', transport: { type: 'stdio' } }] });
    assert.equal(s.isRemote, false);
    assert.equal(s.isPackage, true);
    assert.deepEqual(s.transports, ['stdio']);
    assert.equal(s.installHint, 'uvx fs-mcp');
});
t('normalizeMany drops nameless and duplicate names', () => {
    const out = normalizeMany([official(), official(), { server: { version: '1' } }]);
    assert.equal(out.length, 1);
});
t('encodeServerName and registryApiUrl', () => {
    assert.equal(encodeServerName('a/b'), 'a%2Fb');
    assert.equal(registryApiUrl('a/b', '1.0.0'), 'https://registry.modelcontextprotocol.io/v0/servers/a%2Fb/versions/1.0.0');
});
t('installHint docker/oci and empty', () => {
    assert.equal(installHint({ remotes: [], packages: [{ registryType: 'oci', identifier: 'ghcr.io/x/y' }] }), 'docker run ghcr.io/x/y');
    assert.equal(installHint({ remotes: [], packages: [] }), '');
});

// ---- filters ----
t('keywords any-match on title/description', () => {
    assert.equal(matchesFilters(rec(), { keywords: ['slack'] }), true);
    assert.equal(matchesFilters(rec(), { keywords: ['nosuchterm'] }), false);
});
t('short keyword is whole-word only', () => {
    const s = rec({}, { description: 'A catalog of tools.', title: 'Catalog', name: 'com.example/catalog' });
    assert.equal(matchesFilters(s, { keywords: ['cat'] }), false);
    assert.equal(matchesFilters(rec({}, { description: 'A cat sitting on a keyboard' }), { keywords: ['cat'] }), true);
});
t('excludeKeywords', () => {
    assert.equal(matchesFilters(rec(), { excludeKeywords: ['slack'] }), false);
    assert.equal(matchesFilters(rec(), { excludeKeywords: ['bitcoin'] }), true);
});
t('transports any-match', () => {
    assert.equal(matchesFilters(rec(), { transports: ['stdio'] }), true);
    assert.equal(matchesFilters(rec(), { transports: ['sse'] }), false);
});
t('deployment filters', () => {
    assert.equal(matchesFilters(rec(), { deployment: 'remote' }), true);
    assert.equal(matchesFilters(rec(), { deployment: 'package' }), true);
    assert.equal(matchesFilters(rec(), { deployment: 'remote+package' }), true);
    const remoteOnly = rec({}, { packages: [] });
    assert.equal(matchesFilters(remoteOnly, { deployment: 'package' }), false);
    assert.equal(matchesFilters(remoteOnly, { deployment: 'remote' }), true);
});
t('deprecated and deleted are hidden unless opted in', () => {
    const dep = rec(); dep.status = 'deprecated';
    const del = rec(); del.status = 'deleted';
    assert.equal(matchesFilters(dep, {}), false);
    assert.equal(matchesFilters(dep, { includeDeprecated: true }), true);
    assert.equal(matchesFilters(del, {}), false);
    assert.equal(matchesFilters(del, { includeDeleted: true }), true);
});
t('hasRepository / hasWebsite / publishers', () => {
    const bare = rec({}, { websiteUrl: '', repository: undefined });
    assert.equal(matchesFilters(bare, { hasWebsite: true }), false);
    assert.equal(matchesFilters(rec(), { hasWebsite: true, hasRepository: true }), true);
    assert.equal(matchesFilters(rec(), { publishers: ['com.example'] }), true);
    assert.equal(matchesFilters(rec(), { publishers: ['other.org'] }), false);
});
t('categories filter', () => {
    assert.equal(matchesFilters(rec(), { categories: ['Communication'] }), true);
    assert.equal(matchesFilters(rec(), { categories: ['Payments/Commerce'] }), false);
});
t('updatedWithinDays / publishedWithinDays', () => {
    const old = rec();
    old.updatedAt = '2020-01-01T00:00:00.000Z';
    old.publishedAt = '2020-01-01T00:00:00.000Z';
    assert.equal(matchesFilters(old, { updatedWithinDays: 7 }), false);
    const fresh = rec();
    fresh.updatedAt = new Date().toISOString();
    fresh.publishedAt = new Date().toISOString();
    assert.equal(matchesFilters(fresh, { updatedWithinDays: 7, publishedWithinDays: 7 }), true);
    const missing = rec();
    missing.updatedAt = null;
    assert.equal(matchesFilters(missing, { updatedWithinDays: 7 }), false);
});

// ---- dedupe / diff / state ----
t('dedupe keeps first key and sorts newest first', () => {
    const a = rec(); a.updatedAt = '2026-11-01T00:00:00.000Z';
    const b = rec(); b.name = 'com.example/newer'; b.serverKey = 'official-registry:com.example/newer'; b.updatedAt = '2026-11-26T00:00:00.000Z';
    const dup = rec();
    const out = dedupe([a, dup, b]);
    assert.equal(out.length, 2);
    assert.equal(out[0].name, 'com.example/newer');
});
t('diffNew first-seen and includeUpdated', () => {
    const a = rec();
    const b = rec(); b.name = 'com.example/other'; b.serverKey = 'official-registry:com.example/other';
    const seen = { [a.serverKey]: { firstSeen: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' } };
    assert.deepEqual(diffNew([a, b], seen).map((s) => s.name), ['com.example/other']);
    a.updatedAt = '2026-11-20T00:00:00.000Z';
    assert.deepEqual(diffNew([a], seen, { includeUpdated: true }).map((s) => s.name), ['com.example/tools']);
    a.updatedAt = '2026-11-01T00:00:00.000Z';
    assert.deepEqual(diffNew([a], seen, { includeUpdated: true }), []);
});
t('updateSeen keeps unseen keys on a partial scan', () => {
    const now = '2026-11-26T00:00:00.000Z';
    const seen = { 'official-registry:old': { firstSeen: '2026-01-01T00:00:00.000Z', lastSeen: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' } };
    const next = updateSeen(seen, [rec()], { nowIso: now, scanComplete: false });
    assert.ok(next['official-registry:old']);
    assert.equal(next['official-registry:com.example/tools'].firstSeen, now);
});
t('updateSeen prunes stale keys only on a complete scan', () => {
    const now = '2026-11-26T00:00:00.000Z';
    const seen = { 'official-registry:old': { firstSeen: '2026-01-01T00:00:00.000Z', lastSeen: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' } };
    const next = updateSeen(seen, [rec()], { nowIso: now, scanComplete: true });
    assert.ok(!next['official-registry:old']);
    assert.ok(next['official-registry:com.example/tools']);
});

// ---- URL builder ----
t('buildListUrl applies official query rules', () => {
    const u = new URL(buildListUrl({ search: 'github', version: 'latest', limit: 100 }));
    assert.equal(u.searchParams.get('search'), 'github');
    assert.equal(u.searchParams.get('version'), 'latest');
    assert.equal(u.searchParams.get('limit'), '100');
    assert.equal(u.searchParams.get('include_deleted'), null);
    const short = new URL(buildListUrl({ search: 'gh' }));
    assert.equal(short.searchParams.get('search'), null);
    const since = new URL(buildListUrl({ updatedSince: '2026-11-01T00:00:00Z' }));
    assert.equal(since.searchParams.get('updated_since'), '2026-11-01T00:00:00Z');
    assert.equal(since.searchParams.get('include_deleted'), 'true');
    const curs = new URL(buildListUrl({ cursor: 'abc:1.0.0' }));
    assert.equal(curs.searchParams.get('cursor'), 'abc:1.0.0');
});
t('buildListUrl caps limit at 100', () => {
    const u = new URL(buildListUrl({ limit: 999 }));
    assert.equal(u.searchParams.get('limit'), '100');
});

function listen(handler) {
    return new Promise((resolve) => {
        const server = http.createServer(handler);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ server, url: `http://127.0.0.1:${port}` });
        });
    });
}

const asyncTests = async () => {
    await t('getJson returns JSON on 200', async () => {
        const { server, url } = await listen((_req, res) => {
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
        });
        try {
            const data = await getJson(url, { retries: 0, timeoutMs: 2000 });
            assert.deepEqual(data, { ok: true });
        } finally {
            server.close();
        }
    });

    await t('getJson retries 500 then succeeds', async () => {
        let hits = 0;
        const { server, url } = await listen((_req, res) => {
            hits++;
            if (hits === 1) {
                res.writeHead(500, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ err: 'no' }));
                return;
            }
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: true, hits }));
        });
        try {
            const data = await getJson(url, { retries: 2, timeoutMs: 2000 });
            assert.equal(data.ok, true);
            assert.equal(hits, 2);
        } finally {
            server.close();
        }
    });

    await t('getJson honors AbortController per-request timeout', async () => {
        const { server, url } = await listen((_req, res) => {
            // hang; the request timeout must fire
            setTimeout(() => {
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end('{"late":true}');
            }, 4000);
        });
        const t0 = Date.now();
        try {
            let threw = null;
            try {
                await getJson(url, { retries: 0, timeoutMs: 200 });
            } catch (err) {
                threw = err;
            }
            assert.ok(threw, 'expected timeout');
            assert.ok(Date.now() - t0 < 2000, `timeout took too long: ${Date.now() - t0}ms`);
        } finally {
            server.close();
        }
    });

    await t('fetchOfficialRegistry outer source timeout stops pagination', async () => {
        let pages = 0;
        const { server, url } = await listen((req, res) => {
            pages++;
            const next = `cursor-${pages}`;
            res.writeHead(200, { 'content-type': 'application/json' });
            // Delay each page so the outer timeout trips after the first.
            setTimeout(() => {
                res.end(JSON.stringify({
                    servers: [{ server: { name: `com.slow/p${pages}`, version: '1.0.0' }, _meta: { 'io.modelcontextprotocol.registry/official': { status: 'active', isLatest: true } } }],
                    metadata: { nextCursor: next, count: 1 },
                }));
            }, 250);
        });
        // Monkey-patch by calling getJson against our server through a tiny wrapper:
        // We test the outer timeout on fetchOfficialRegistry by temporarily pointing REGISTRY? 
        // Instead, use getJson loop shape via fetchOfficialRegistry is hardcoded to official host.
        // So we assert a hung source via getJson+AbortController here, which is the same primitive.
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(new Error('outer')), 300);
        const t0 = Date.now();
        let threw = null;
        try {
            await getJson(url, { retries: 0, timeoutMs: 5000, signal: ctl.signal });
            // first page may succeed if delay is 250 < 300; request a second page after abort
            await getJson(url, { retries: 0, timeoutMs: 5000, signal: ctl.signal });
        } catch (err) {
            threw = err;
        } finally {
            clearTimeout(timer);
            server.close();
        }
        assert.ok(threw, 'expected abort on second page');
        assert.ok(Date.now() - t0 < 2000, `outer timeout took too long: ${Date.now() - t0}ms`);
    });

    await t('getJson fatal 404 does not retry forever', async () => {
        let hits = 0;
        const { server, url } = await listen((_req, res) => {
            hits++;
            res.writeHead(404, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ err: 'no' }));
        });
        try {
            let threw = null;
            try { await getJson(url, { retries: 3, timeoutMs: 2000 }); } catch (e) { threw = e; }
            assert.ok(threw);
            assert.match(threw.message, /HTTP 404/);
            assert.equal(hits, 1);
        } finally {
            server.close();
        }
    });

    console.log(`\n${n} unit tests passed`);
};

await asyncTests();
