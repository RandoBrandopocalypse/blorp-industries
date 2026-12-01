import assert from 'node:assert/strict';
import http from 'node:http';
import { openAlexId, doiOf, doiUrl, normalizeWork, normalizeFunder, normalizeMany } from '../src/normalize.js';
import { matchesFilters, applyFilters, normalizeEntity } from '../src/filter.js';
import { getJson, buildWorksUrl, buildFundersUrl, normalizeSortBy, OPENALEX_WORKS_URL, OPENALEX_FUNDERS_URL, UA } from '../src/sources.js';

let n = 0;
const t = (name, fn) => {
    const r = fn();
    if (r && typeof r.then === 'function') return r.then(() => { n++; console.log('ok -', name); });
    n++; console.log('ok -', name);
};

const work = (over = {}) => ({
    id: 'https://openalex.org/W7212496298',
    doi: 'https://doi.org/10.17632/3r47rvgdg7',
    display_name: 'BLOSSOM statistical analysis plan v1.1',
    publication_year: 2026,
    publication_date: '2026-11-26',
    cited_by_count: 12,
    type: 'article',
    language: 'en',
    open_access: { is_oa: true, oa_url: 'https://example.edu/paper.pdf' },
    authorships: [
        { author: { display_name: 'Lindsay Wu' }, countries: ['US'] },
        { author: { display_name: 'Ada Lovelace' }, countries: ['GB'] },
    ],
    funders: [{ id: 'https://openalex.org/F4320332161', display_name: 'National Institutes of Health' }],
    ...over,
});

t('openAlexId, doiOf, doiUrl', () => {
    assert.equal(openAlexId('https://openalex.org/W7212496298'), 'W7212496298');
    assert.equal(doiOf({ doi: 'https://doi.org/10.17632/3r47rvgdg7' }), '10.17632/3r47rvgdg7');
    assert.equal(doiUrl('10.1/abc'), 'https://doi.org/10.1/abc');
});
t('normalizeWork flattens official payload', () => {
    const rec = normalizeWork(work());
    assert.equal(rec.entity, 'works');
    assert.equal(rec.id, 'W7212496298');
    assert.equal(rec.title, 'BLOSSOM statistical analysis plan v1.1');
    assert.equal(rec.doi, '10.17632/3r47rvgdg7');
    assert.equal(rec.citedByCount, 12);
    assert.equal(rec.isOpenAccess, true);
    assert.deepEqual(rec.authors, ['Lindsay Wu', 'Ada Lovelace']);
    assert.ok(rec.countries.includes('US'));
    assert.deepEqual(rec.funders, ['National Institutes of Health']);
    assert.equal(rec.openAlexUrl, 'https://openalex.org/W7212496298');
    assert.equal(rec.source, 'openalex');
});
t('normalizeFunder flattens official payload', () => {
    const rec = normalizeFunder({
        id: 'https://openalex.org/F4320332161',
        display_name: 'National Institutes of Health',
        country_code: 'US',
        cited_by_count: 100,
        works_count: 50,
        homepage_url: 'http://www.nih.gov',
        ids: { ror: 'https://ror.org/01cwqze88', doi: 'https://doi.org/10.13039/100000002' },
        description: 'US biomedical funder',
    });
    assert.equal(rec.entity, 'funders');
    assert.equal(rec.name, 'National Institutes of Health');
    assert.equal(rec.country, 'US');
    assert.equal(rec.citedByCount, 100);
    assert.equal(rec.ror.includes('01cwqze88'), true);
});
t('normalizeMany drops nameless and duplicate ids', () => {
    const out = normalizeMany([work(), work(), { display_name: '' }], 'works');
    assert.equal(out.length, 1);
});
t('normalizeEntity and normalizeSortBy', () => {
    assert.equal(normalizeEntity('FUNDERS'), 'funders');
    assert.equal(normalizeEntity(''), 'works');
    assert.equal(normalizeSortBy('cited_by_count:desc'), 'cited_by_count:desc');
    assert.equal(normalizeSortBy('', 'works'), 'publication_date:desc');
    assert.equal(normalizeSortBy('', 'funders'), 'cited_by_count:desc');
});
t('matchesFilters year, OA, citations, and search', () => {
    const rec = normalizeWork(work());
    assert.equal(matchesFilters(rec, {}), true);
    assert.equal(matchesFilters(rec, { fromYear: 2026 }), true);
    assert.equal(matchesFilters(rec, { fromYear: 2027 }), false);
    assert.equal(matchesFilters(rec, { openAccessOnly: true }), true);
    assert.equal(matchesFilters(rec, { minCitations: 12 }), true);
    assert.equal(matchesFilters(rec, { minCitations: 13 }), false);
    assert.equal(matchesFilters(rec, { search: 'blossom' }), true);
    assert.equal(matchesFilters(rec, { search: 'zzzz' }), false);
    const closed = normalizeWork(work({ id: 'https://openalex.org/W1', open_access: { is_oa: false } }));
    assert.equal(matchesFilters(closed, { openAccessOnly: true }), false);
});
t('applyFilters caps maxResults at default 50', () => {
    const recs = Array.from({ length: 80 }, (_, i) => normalizeWork(work({ id: `https://openalex.org/W${i}` })));
    const out = applyFilters(recs, {}, { maxResults: 50 });
    assert.equal(out.items.length, 50);
    assert.equal(out.truncated, true);
});
t('buildWorksUrl and buildFundersUrl use official endpoints and filters', () => {
    const w = new URL(buildWorksUrl({ search: 'climate', fromYear: 2020, openAccessOnly: true, minCitations: 50, sortBy: 'cited_by_count:desc', perPage: 50 }));
    assert.equal(`${w.origin}${w.pathname}`, OPENALEX_WORKS_URL);
    assert.equal(w.searchParams.get('search'), 'climate');
    assert.equal(w.searchParams.get('sort'), 'cited_by_count:desc');
    assert.equal(w.searchParams.get('per-page'), '50');
    const filter = w.searchParams.get('filter');
    assert.match(filter, /from_publication_date:2020-01-01/);
    assert.match(filter, /is_oa:true/);
    assert.match(filter, /cited_by_count:>49/);
    assert.equal(w.searchParams.get('mailto'), null); // only sent when the user sets contactEmail
    const f = new URL(buildFundersUrl({ search: 'national', perPage: 25 }));
    assert.equal(`${f.origin}${f.pathname}`, OPENALEX_FUNDERS_URL);
    assert.equal(f.searchParams.get('search'), 'national');
    assert.match(UA, /contact@example\.com/);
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
