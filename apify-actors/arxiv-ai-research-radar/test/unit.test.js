import assert from 'node:assert/strict';
import http from 'node:http';
import {
    SEARCH_API, DEFAULT_CATEGORIES, DEFAULT_SORT, DEFAULT_MAX_RESULTS,
    clampInt, normalizeCategory, parseCategories, parseSortBy, applyDefaults,
    quoteQueryTerm, buildSearchQuery, buildSearchUrl, unescapeXml, parseArxivId,
    parseEntry, parseAtomFeed, combineSignals, getText,
} from '../src/main.js';

const SAMPLE_ENTRY = `
<entry>
  <id>http://arxiv.org/abs/2611.34942v1</id>
  <title>Spectrum Adaptation of AI-Native Autoencoder Communications
  with Transfer Learning</title>
  <updated>2026-11-25T18:59:57Z</updated>
  <link href="https://arxiv.org/abs/2611.34942v1" rel="alternate" type="text/html"/>
  <link href="https://arxiv.org/pdf/2611.34942v1" rel="related" type="application/pdf" title="pdf"/>
  <summary>End-to-end physical-layer learning &amp; detection operations.</summary>
  <category term="cs.NI" scheme="http://arxiv.org/schemas/atom"/>
  <category term="cs.AI" scheme="http://arxiv.org/schemas/atom"/>
  <published>2026-11-25T18:59:57Z</published>
  <arxiv:primary_category term="cs.NI"/>
  <author><name>Yalin E. Sagduyu</name></author>
  <author><name>Tugba Erpek</name></author>
</entry>`;

const SAMPLE_FEED = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom" xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/">
  <opensearch:totalResults>493370</opensearch:totalResults>
  ${SAMPLE_ENTRY}
</feed>`;

let n = 0;
const queue = [];
const t = (name, fn) => {
    const r = fn();
    if (r && typeof r.then === 'function') return r.then(() => { n++; console.log('ok -', name); });
    n++;
    console.log('ok -', name);
};
const add = (name, fn) => queue.push(() => t(name, fn));

add('parseCategories defaults to cs.AI, cs.LG, cs.CL and maps aliases', () => {
    assert.deepEqual(parseCategories(undefined), ['cs.AI', 'cs.LG', 'cs.CL']);
    assert.deepEqual(parseCategories(''), [...DEFAULT_CATEGORIES]);
    assert.deepEqual(parseCategories('AI,cs.CV,ml'), ['cs.AI', 'cs.CV', 'stat.ML']);
    assert.equal(normalizeCategory('cs.lg'), 'cs.LG');
    assert.equal(normalizeCategory('not a cat'), '');
});

add('applyDefaults uses empty/default input {}', () => {
    const d = applyDefaults({});
    assert.deepEqual(d.categories, DEFAULT_CATEGORIES);
    assert.equal(d.keyword, '');
    assert.equal(d.sortBy, DEFAULT_SORT);
    assert.equal(d.maxResults, DEFAULT_MAX_RESULTS);
});

add('applyDefaults trims and normalizes user input', () => {
    const d = applyDefaults({ categories: ['cs.CV', 'CV'], keyword: '  transformer  ', sortBy: 'updated', maxResults: 0 });
    assert.deepEqual(d.categories, ['cs.CV']);
    assert.equal(d.keyword, 'transformer');
    assert.equal(d.sortBy, 'lastUpdatedDate');
    assert.equal(d.maxResults, 1);
    assert.equal(parseSortBy('relevance'), 'relevance');
});

add('buildSearchQuery and buildSearchUrl encode official Atom params', () => {
    assert.equal(buildSearchQuery({ categories: DEFAULT_CATEGORIES, keyword: '' }), '(cat:cs.AI OR cat:cs.LG OR cat:cs.CL)');
    assert.equal(buildSearchQuery({ categories: ['cs.CV'], keyword: 'transformer' }), 'all:transformer AND cat:cs.CV');
    assert.equal(quoteQueryTerm('multi word'), '"multi word"');
    const u = new URL(buildSearchUrl(applyDefaults({})));
    assert.equal(`${u.origin}${u.pathname}`, SEARCH_API);
    assert.equal(u.searchParams.get('search_query'), '(cat:cs.AI OR cat:cs.LG OR cat:cs.CL)');
    assert.equal(u.searchParams.get('start'), '0');
    assert.equal(u.searchParams.get('max_results'), '50');
    assert.equal(u.searchParams.get('sortBy'), 'submittedDate');
    assert.equal(u.searchParams.get('sortOrder'), 'descending');
});

add('unescapeXml and parseArxivId', () => {
    assert.equal(unescapeXml('A &amp; B &lt;C&gt;'), 'A & B <C>');
    assert.deepEqual(parseArxivId('http://arxiv.org/abs/2611.34942v1'), { arxivId: '2611.34942', version: 'v1' });
    assert.deepEqual(parseArxivId('https://arxiv.org/abs/hep-th/9901001v2'), { arxivId: 'hep-th/9901001', version: 'v2' });
});

add('parseEntry maps official Atom fields', () => {
    const rec = parseEntry(SAMPLE_ENTRY);
    assert.equal(rec.arxivId, '2611.34942');
    assert.equal(rec.version, 'v1');
    assert.equal(rec.title, 'Spectrum Adaptation of AI-Native Autoencoder Communications with Transfer Learning');
    assert.deepEqual(rec.authors, ['Yalin E. Sagduyu', 'Tugba Erpek']);
    assert.equal(rec.primaryCategory, 'cs.NI');
    assert.deepEqual(rec.categories, ['cs.NI', 'cs.AI']);
    assert.equal(rec.published, '2026-11-25T18:59:57Z');
    assert.equal(rec.updated, '2026-11-25T18:59:57Z');
    assert.equal(rec.summary, 'End-to-end physical-layer learning & detection operations.');
    assert.equal(rec.pdfUrl, 'https://arxiv.org/pdf/2611.34942v1');
    assert.equal(rec.absUrl, 'https://arxiv.org/abs/2611.34942v1');
    assert.equal(rec.source, 'arxiv');
});

add('parseAtomFeed reads totalResults and entries', () => {
    const feed = parseAtomFeed(SAMPLE_FEED);
    assert.equal(feed.totalResults, 493370);
    assert.equal(feed.entries.length, 1);
    assert.equal(feed.entries[0].arxivId, '2611.34942');
});

add('combineSignals and getText retry/timeout', async () => {
    const a = new AbortController();
    const b = new AbortController();
    const combined = combineSignals([a.signal, b.signal]);
    b.abort(new Error('boom'));
    assert.equal(combined.aborted, true);
    let hits = 0;
    const server = http.createServer((req, res) => {
        hits++;
        if (req.url === '/hang') return;
        if (hits < 3) { res.writeHead(500); res.end('nope'); return; }
        res.writeHead(200, { 'Content-Type': 'application/atom+xml' });
        res.end(SAMPLE_FEED);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    try {
        const xml = await getText(`http://127.0.0.1:${port}/ok`, { retries: 2, timeoutMs: 2000 });
        assert.ok(xml.includes('2611.34942'));
        let caught;
        try { await getText(`http://127.0.0.1:${port}/hang`, { retries: 0, timeoutMs: 80 }); } catch (e) { caught = e; }
        assert.equal(caught.timedOut, true);
    } finally { server.close(); }
});

add('official endpoint are official', () => {
    assert.equal(SEARCH_API, 'https://export.arxiv.org/api/query');
    const blob = JSON.stringify({ SEARCH_API, applyDefaults: applyDefaults({}), DEFAULT_CATEGORIES });
});

for (const step of queue) await step();
console.log(`\n${n} tests passed`);
