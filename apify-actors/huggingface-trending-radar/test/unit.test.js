import assert from 'node:assert/strict';
import http from 'node:http';
import {
    ENDPOINTS, DEFAULT_RESOURCE_TYPE, DEFAULT_SORT, DEFAULT_MAX_RESULTS,
    clampInt, parseResourceType, parseSortBy, resourceTypesToFetch, applyDefaults,
    licenseFromTags, authorFromId, buildHubUrl, buildSearchUrl, normalizeItem,
    sortKey, mergeItems, combineSignals, getJson,
} from '../src/main.js';

let n = 0;
const queue = [];
const t = (name, fn) => {
    const r = fn();
    if (r && typeof r.then === 'function') return r.then(() => { n++; console.log('ok -', name); });
    n++;
    console.log('ok -', name);
};
const add = (name, fn) => queue.push(() => t(name, fn));

add('parseResourceType and parseSortBy with defaults and aliases', () => {
    assert.equal(parseResourceType(undefined), 'models');
    assert.equal(parseResourceType('model'), 'models');
    assert.equal(parseResourceType('DATASETS'), 'datasets');
    assert.equal(parseResourceType('space'), 'spaces');
    assert.equal(parseResourceType('nope'), 'models');
    assert.equal(parseSortBy('trendingScore'), 'trending');
    assert.equal(parseSortBy('downloads'), 'downloads');
    assert.equal(parseSortBy('nope'), 'trending');
    assert.deepEqual(resourceTypesToFetch('all'), ['models', 'datasets', 'spaces']);
    assert.deepEqual(resourceTypesToFetch('models'), ['models']);
});

add('applyDefaults uses empty/default input {}', () => {
    const d = applyDefaults({});
    assert.equal(d.resourceType, DEFAULT_RESOURCE_TYPE);
    assert.equal(d.search, '');
    assert.equal(d.pipelineTag, '');
    assert.equal(d.sortBy, DEFAULT_SORT);
    assert.equal(d.maxResults, DEFAULT_MAX_RESULTS);
});

add('applyDefaults trims user input', () => {
    const d = applyDefaults({ resourceType: 'dataset', search: '  llama  ', pipelineTag: ' text-generation ', sortBy: 'likes', maxResults: 0 });
    assert.equal(d.resourceType, 'datasets');
    assert.equal(d.search, 'llama');
    assert.equal(d.pipelineTag, 'text-generation');
    assert.equal(d.sortBy, 'likes');
    assert.equal(d.maxResults, 1);
});

add('license, author, and Hub URL helpers', () => {
    assert.equal(licenseFromTags(['transformers', 'license:apache-2.0', 'region:us']), 'apache-2.0');
    assert.equal(licenseFromTags(['foo']), '');
    assert.equal(authorFromId('thinkingmachines/Inkling-2-Mini'), 'thinkingmachines');
    assert.equal(authorFromId('gpt2'), 'gpt2');
    assert.equal(buildHubUrl('org/model', 'models'), 'https://huggingface.co/org/model');
    assert.equal(buildHubUrl('org/data', 'datasets'), 'https://huggingface.co/datasets/org/data');
    assert.equal(buildHubUrl('org/app', 'spaces'), 'https://huggingface.co/spaces/org/app');
});

add('buildSearchUrl encodes official Hub query params', () => {
    const empty = new URL(buildSearchUrl('models', applyDefaults({})));
    assert.equal(empty.origin + empty.pathname, ENDPOINTS.models);
    assert.equal(empty.searchParams.get('sort'), 'trendingScore');
    assert.equal(empty.searchParams.get('direction'), '-1');
    assert.equal(empty.searchParams.get('limit'), '50');
    const full = new URL(buildSearchUrl('datasets', { search: 'bert', pipelineTag: 'text-classification', sortBy: 'downloads', limit: 25, skip: 50 }));
    assert.equal(full.origin + full.pathname, ENDPOINTS.datasets);
    assert.equal(full.searchParams.get('search'), 'bert');
    assert.equal(full.searchParams.get('pipeline_tag'), 'text-classification');
    assert.equal(full.searchParams.get('sort'), 'downloads');
    assert.equal(full.searchParams.get('skip'), '50');
    assert.throws(() => buildSearchUrl('all'));
});

add('normalizeItem maps official Hub fields and derives author/license', () => {
    const rec = normalizeItem({
        id: 'thinkingmachines/Inkling-2-Mini',
        likes: 6184,
        trendingScore: 1385.5,
        downloads: 96527,
        tags: ['transformers', 'license:apache-2.0'],
        pipeline_tag: 'image-text-to-text',
        library_name: 'transformers',
        createdAt: '2026-11-17T00:26:57.000Z',
    }, 'models');
    assert.equal(rec.id, 'thinkingmachines/Inkling-2-Mini');
    assert.equal(rec.author, 'thinkingmachines');
    assert.equal(rec.resourceType, 'models');
    assert.equal(rec.pipelineTag, 'image-text-to-text');
    assert.equal(rec.likes, 6184);
    assert.equal(rec.downloads, 96527);
    assert.equal(rec.trendingScore, 1385.5);
    assert.equal(rec.license, 'apache-2.0');
    assert.equal(rec.url, 'https://huggingface.co/thinkingmachines/Inkling-2-Mini');
    assert.equal(rec.source, 'huggingface');
});

add('normalizeItem leaves missing space downloads as null', () => {
    const rec = normalizeItem({ id: 'enzostvs/deepsite', likes: 16604, sdk: 'docker', tags: ['docker'], createdAt: '2025-03-26T19:26:05.000Z' }, 'spaces');
    assert.equal(rec.downloads, null);
    assert.equal(rec.libraryName, 'docker');
    assert.equal(rec.url, 'https://huggingface.co/spaces/enzostvs/deepsite');
});

add('mergeItems sorts, dedupes, and caps', () => {
    const merged = mergeItems([
        { records: [normalizeItem({ id: 'a/m', likes: 1, trendingScore: 10, downloads: 5 }, 'models')] },
        { records: [normalizeItem({ id: 'a/m', likes: 1, trendingScore: 10, downloads: 5 }, 'models'), normalizeItem({ id: 'b/m', likes: 9, trendingScore: 50, downloads: 1 }, 'models')] },
    ], 'trending', 10);
    assert.deepEqual(merged.map((r) => r.id), ['b/m', 'a/m']);
    assert.equal(sortKey(merged[0], 'trending'), 50);
});

add('combineSignals and getJson retry/timeout', async () => {
    const a = new AbortController();
    const b = new AbortController();
    combineSignals([a.signal, b.signal]);
    b.abort(new Error('boom'));
    let hits = 0;
    const server = http.createServer((req, res) => {
        hits++;
        if (req.url === '/hang') return;
        if (hits < 3) { res.writeHead(500); res.end('nope'); return; }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([{ ok: true, hits }]));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    try {
        const data = await getJson(`http://127.0.0.1:${port}/ok`, { retries: 2, timeoutMs: 2000 });
        assert.equal(data[0].ok, true);
        let caught;
        try { await getJson(`http://127.0.0.1:${port}/hang`, { retries: 0, timeoutMs: 80 }); } catch (e) { caught = e; }
        assert.equal(caught.timedOut, true);
    } finally { server.close(); }
});

add('official endpoints are official', () => {
    assert.equal(ENDPOINTS.models, 'https://huggingface.co/api/models');
    assert.equal(ENDPOINTS.datasets, 'https://huggingface.co/api/datasets');
    assert.equal(ENDPOINTS.spaces, 'https://huggingface.co/api/spaces');
    const blob = JSON.stringify({ ENDPOINTS, applyDefaults: applyDefaults({}) });
});

for (const step of queue) await step();
console.log(`\n${n} tests passed`);
