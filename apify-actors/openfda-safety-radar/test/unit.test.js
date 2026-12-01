import assert from 'node:assert/strict';
import http from 'node:http';
import {
    ENDPOINTS, VALID_CATEGORIES, DEFAULT_CATEGORY, DEFAULT_MAX_RESULTS,
    clampInt, parseCategory, parseClassification, normalizeState, normalizeDate,
    escapeLucene, applyDefaults, categoriesToFetch, buildSearchQuery, buildSearchUrl,
    inferCategory, normalizeRecall, mergeRecalls, combineSignals, getJson,
} from '../src/main.js';

let n = 0;
const queue = [];
const t = (name, fn) => {
    const r = fn();
    if (r && typeof r.then === 'function') {
        return r.then(() => { n++; console.log('ok -', name); });
    }
    n++;
    console.log('ok -', name);
};
const add = (name, fn) => queue.push(() => t(name, fn));

add('clampInt falls back and clamps', () => {
    assert.equal(clampInt(undefined, 50, 1, 1000), 50);
    assert.equal(clampInt(0, 50, 1, 1000), 1);
    assert.equal(clampInt(9999, 50, 1, 1000), 1000);
});

add('parseCategory defaults to all and accepts aliases', () => {
    assert.equal(parseCategory(undefined), 'all');
    assert.equal(parseCategory(''), 'all');
    assert.equal(parseCategory('FOOD'), 'food');
    assert.equal(parseCategory('drugs'), 'drug');
    assert.equal(parseCategory('Devices'), 'device');
    assert.equal(parseCategory('nope'), 'all');
    assert.deepEqual(VALID_CATEGORIES, ['food', 'drug', 'device', 'all']);
    assert.equal(DEFAULT_CATEGORY, 'all');
});

add('categoriesToFetch expands all into the three official endpoints', () => {
    assert.deepEqual(categoriesToFetch('all'), ['food', 'drug', 'device']);
    assert.deepEqual(categoriesToFetch('food'), ['food']);
});

add('parseClassification maps Class I/II/III aliases', () => {
    assert.equal(parseClassification(''), '');
    assert.equal(parseClassification('Class I'), 'Class I');
    assert.equal(parseClassification('i'), 'Class I');
    assert.equal(parseClassification('1'), 'Class I');
    assert.equal(parseClassification('class ii'), 'Class II');
    assert.equal(parseClassification('III'), 'Class III');
    assert.equal(parseClassification('banana'), '');
});

add('normalizeState accepts USPS codes and names', () => {
    assert.equal(normalizeState('ca'), 'CA');
    assert.equal(normalizeState('California'), 'CA');
    assert.equal(normalizeState('New York'), 'NY');
    assert.equal(normalizeState(''), '');
});

add('normalizeDate converts openFDA YYYYMMDD to ISO', () => {
    assert.equal(normalizeDate('20261118'), '2026-11-18');
    assert.equal(normalizeDate('2026-11-18'), '2026-11-18');
    assert.equal(normalizeDate(''), '');
    assert.equal(normalizeDate(null), '');
});

add('escapeLucene escapes reserved characters', () => {
    assert.equal(escapeLucene('listeria'), 'listeria');
    assert.ok(escapeLucene('foo:bar').includes('\\:'));
    assert.ok(escapeLucene('a && b').includes('\\&&'));
});

add('applyDefaults uses empty/default input {} correctly', () => {
    const d = applyDefaults({});
    assert.equal(d.category, 'all');
    assert.equal(d.keyword, '');
    assert.equal(d.classification, '');
    assert.equal(d.state, '');
    assert.equal(d.status, '');
    assert.equal(d.maxResults, DEFAULT_MAX_RESULTS);
});

add('applyDefaults trims and normalizes user input', () => {
    const d = applyDefaults({
        category: 'DRUG',
        keyword: '  listeria  ',
        classification: '1',
        state: 'California',
        status: 'Ongoing',
        maxResults: 0,
    });
    assert.equal(d.category, 'drug');
    assert.equal(d.keyword, 'listeria');
    assert.equal(d.classification, 'Class I');
    assert.equal(d.state, 'CA');
    assert.equal(d.status, 'Ongoing');
    assert.equal(d.maxResults, 1);
});

add('buildSearchQuery ANDs official openFDA filters', () => {
    assert.equal(buildSearchQuery({}), '');
    assert.equal(buildSearchQuery({ keyword: 'listeria' }), '(listeria)');
    const q = buildSearchQuery({
        keyword: 'peanut butter',
        classification: 'Class I',
        state: 'CA',
        status: 'Ongoing',
    });
    assert.ok(q.includes('("peanut butter")') || q.includes('peanut'));
    assert.ok(q.includes('classification.exact:"Class I"'));
    assert.ok(q.includes('state.exact:CA'));
    assert.ok(q.includes('status.exact:Ongoing'));
    assert.ok(q.includes(' AND '));
});

add('buildSearchUrl hits the official endpoint with sort and limit', () => {
    const url = new URL(buildSearchUrl('food', { keyword: 'listeria', limit: 50 }));
    assert.equal(url.origin + url.pathname, ENDPOINTS.food);
    assert.equal(url.searchParams.get('search'), '(listeria)');
    assert.equal(url.searchParams.get('sort'), 'report_date:desc');
    assert.equal(url.searchParams.get('limit'), '50');
    assert.throws(() => buildSearchUrl('all', { limit: 10 }));
});

add('normalizeRecall maps official enforcement fields and dates', () => {
    const rec = normalizeRecall({
        recall_number: 'H-0203-2027',
        classification: 'Class II',
        status: 'Ongoing',
        recalling_firm: 'Breath of Fresh Air PDX LLC',
        product_description: 'Ground Up Nut Butter Cups',
        reason_for_recall: 'Foreign material: plastic fiber',
        distribution_pattern: 'Oregon and nationwide',
        city: 'Portland',
        state: 'OR',
        country: 'United States',
        report_date: '20261118',
        recall_initiation_date: '20261028',
        event_id: '100258',
        product_type: 'Food',
        product_quantity: '242 boxes',
        voluntary_mandated: 'Voluntary: Firm initiated',
    }, 'food');
    assert.equal(rec.recallNumber, 'H-0203-2027');
    assert.equal(rec.category, 'food');
    assert.equal(rec.classification, 'Class II');
    assert.equal(rec.status, 'Ongoing');
    assert.equal(rec.recallingFirm, 'Breath of Fresh Air PDX LLC');
    assert.equal(rec.productDescription, 'Ground Up Nut Butter Cups');
    assert.equal(rec.reasonForRecall, 'Foreign material: plastic fiber');
    assert.equal(rec.distributionPattern, 'Oregon and nationwide');
    assert.equal(rec.city, 'Portland');
    assert.equal(rec.state, 'OR');
    assert.equal(rec.reportDate, '2026-11-18');
    assert.equal(rec.recallInitiationDate, '2026-10-28');
    assert.equal(rec.source, 'openfda');
});

add('inferCategory uses product_type when present', () => {
    assert.equal(inferCategory('Drugs', 'food'), 'drug');
    assert.equal(inferCategory('Devices', 'food'), 'device');
    assert.equal(inferCategory('', 'food'), 'food');
});

add('mergeRecalls sorts by reportDate desc, dedupes, and caps', () => {
    const merged = mergeRecalls([
        { records: [
            { recallNumber: 'A', reportDate: '2026-11-01', productDescription: 'a' },
            { recallNumber: 'B', reportDate: '2026-11-10', productDescription: 'b' },
        ] },
        { records: [
            { recallNumber: 'B', reportDate: '2026-11-10', productDescription: 'b-dup' },
            { recallNumber: 'C', reportDate: '2026-11-18', productDescription: 'c' },
        ] },
    ], 2);
    assert.deepEqual(merged.map((r) => r.recallNumber), ['C', 'B']);
});

add('combineSignals aborts when any input signal aborts', () => {
    const a = new AbortController();
    const b = new AbortController();
    const combined = combineSignals([a.signal, b.signal]);
    b.abort(new Error('boom'));
    assert.equal(combined.aborted, true);
});

add('getJson retries on 500 and treats openFDA 404 as an empty result', async () => {
    let hits = 0;
    const server = http.createServer((req, res) => {
        hits++;
        if (req.url === '/empty') {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'No matches found' } }));
            return;
        }
        if (hits < 3) {
            res.writeHead(500);
            res.end('nope');
            return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ results: [{ ok: true, hits }] }));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    try {
        const data = await getJson(`http://127.0.0.1:${port}/ok`, { retries: 2, timeoutMs: 2000 });
        assert.equal(data.results[0].ok, true);
        assert.equal(hits, 3);
        const empty = await getJson(`http://127.0.0.1:${port}/empty`, { retries: 0, timeoutMs: 2000 });
        assert.equal(empty.empty, true);
        assert.deepEqual(empty.results, []);
        assert.equal(empty.meta.results.total, 0);
    } finally {
        server.close();
    }
});

add('getJson times out with AbortSignal and sets timedOut', async () => {
    const server = http.createServer(() => { /* never reply */ });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    try {
        let caught;
        try {
            await getJson(`http://127.0.0.1:${port}/hang`, { retries: 0, timeoutMs: 80 });
        } catch (err) {
            caught = err;
        }
        assert.ok(caught, 'expected timeout');
        assert.equal(caught.timedOut, true);
    } finally {
        server.close();
    }
});

add('official endpoints are official', () => {
    assert.equal(ENDPOINTS.food, 'https://api.fda.gov/food/enforcement.json');
    assert.equal(ENDPOINTS.drug, 'https://api.fda.gov/drug/enforcement.json');
    assert.equal(ENDPOINTS.device, 'https://api.fda.gov/device/enforcement.json');
    const blob = JSON.stringify({ ENDPOINTS, applyDefaults: applyDefaults({}) });
});

for (const step of queue) await step();
console.log(`\n${n} tests passed`);
