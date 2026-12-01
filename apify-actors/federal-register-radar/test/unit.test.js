import assert from 'node:assert/strict';
import http from 'node:http';
import {
    normalizeTypeCode, normalizeTypeCodes, agencyNamesOf, agencySlugsOf,
    normalizeDocument, normalizeMany, TYPE_TO_CODE,
} from '../src/normalize.js';
import { matchesFilters, applyFilters, agencyMatches, AGENCY_ALIASES } from '../src/filter.js';
import {
    getJson, buildDocumentsUrl, startDateFromDaysBack, looksLikeAgencySlug,
    FR_DOCUMENTS_URL, FIELDS,
} from '../src/sources.js';

let n = 0;
const t = (name, fn) => {
    const r = fn();
    if (r && typeof r.then === 'function') {
        return r.then(() => { n++; console.log('ok -', name); });
    }
    n++;
    console.log('ok -', name);
};

const raw = (over = {}) => ({
    document_number: '2026-24140',
    title: 'Federal Motor Vehicle Safety Standards: Automatic Emergency Braking',
    type: 'Proposed Rule',
    agencies: [{
        name: 'National Highway Traffic Safety Administration',
        slug: 'national-highway-traffic-safety-administration',
        raw_name: 'NATIONAL HIGHWAY TRAFFIC SAFETY ADMINISTRATION',
    }, {
        name: 'Transportation Department',
        slug: 'transportation-department',
    }],
    agency_names: ['National Highway Traffic Safety Administration', 'Transportation Department'],
    publication_date: '2026-11-27',
    abstract: 'A proposed rule on automatic emergency braking systems.',
    significant: true,
    pdf_url: 'https://www.govinfo.gov/content/pkg/FR-2026-11-27/pdf/2026-24140.pdf',
    html_url: 'https://www.federalregister.gov/documents/2026/11/27/2026-24140/aeb',
    citation: '91 FR 76000',
    action: 'Notice of proposed rulemaking',
    subtype: null,
    ...over,
});

t('normalizeTypeCode maps official codes and display names', () => {
    assert.equal(normalizeTypeCode('RULE'), 'RULE');
    assert.equal(normalizeTypeCode('Proposed Rule'), 'PRORULE');
    assert.equal(normalizeTypeCode('notice'), 'NOTICE');
    assert.equal(normalizeTypeCode('Presidential Document'), 'PRESDOCU');
    assert.equal(normalizeTypeCode('PRESDOCU'), 'PRESDOCU');
    assert.equal(normalizeTypeCode('nope'), '');
    assert.deepEqual(normalizeTypeCodes(['RULE', 'Rule', 'PRORULE', '']), ['RULE', 'PRORULE']);
});
t('startDateFromDaysBack and looksLikeAgencySlug', () => {
    assert.equal(startDateFromDaysBack(0), null);
    assert.equal(startDateFromDaysBack(-1), null);
    assert.equal(startDateFromDaysBack(7, new Date('2026-11-26T17:00:00')), '2026-11-19');
    assert.equal(looksLikeAgencySlug('environmental-protection-agency'), true);
    assert.equal(looksLikeAgencySlug('EPA'), false);
    assert.equal(looksLikeAgencySlug('epa'), false);
});
t('buildDocumentsUrl applies official query rules', () => {
    const u = new URL(buildDocumentsUrl({
        perPage: 50,
        keyword: 'air quality',
        documentTypes: ['PRORULE'],
        agencySlug: 'environmental-protection-agency',
        startDate: '2026-11-19',
        significantOnly: true,
    }));
    assert.equal(`${u.origin}${u.pathname}`, FR_DOCUMENTS_URL);
    assert.equal(u.searchParams.get('order'), 'newest');
    assert.equal(u.searchParams.get('per_page'), '50');
    assert.equal(u.searchParams.get('conditions[term]'), 'air quality');
    assert.deepEqual(u.searchParams.getAll('conditions[type][]'), ['PRORULE']);
    assert.equal(u.searchParams.get('conditions[agencies][]'), 'environmental-protection-agency');
    assert.equal(u.searchParams.get('conditions[publication_date][gte]'), '2026-11-19');
    assert.equal(u.searchParams.get('conditions[significant]'), '1');
    for (const f of FIELDS) assert.ok(u.searchParams.getAll('fields[]').includes(f), f);
});
t('buildDocumentsUrl caps per_page at 1000', () => {
    const u = new URL(buildDocumentsUrl({ perPage: 9999 }));
    assert.equal(u.searchParams.get('per_page'), '1000');
});
t('normalizeDocument flattens official payload', () => {
    const d = normalizeDocument(raw());
    assert.equal(d.documentNumber, '2026-24140');
    assert.equal(d.type, 'Proposed Rule');
    assert.equal(d.typeCode, 'PRORULE');
    assert.equal(d.significant, true);
    assert.deepEqual(d.agencies, ['National Highway Traffic Safety Administration', 'Transportation Department']);
    assert.ok(d.agencySlugs.includes('national-highway-traffic-safety-administration'));
    assert.equal(d.citation, '91 FR 76000');
    assert.equal(d.pdfUrl.endsWith('2026-24140.pdf'), true);
    assert.equal(d.source, 'federal-register');
});
t('normalizeDocument treats missing significant as false and keeps empty abstracts', () => {
    const d = normalizeDocument(raw({ significant: null, abstract: null, type: 'Notice', document_number: '2026-1' }));
    assert.equal(d.significant, false);
    assert.equal(d.abstract, '');
    assert.equal(d.typeCode, 'NOTICE');
});
t('normalizeMany drops empty and duplicate document numbers', () => {
    const out = normalizeMany([raw(), raw(), { title: '' }]);
    assert.equal(out.length, 1);
});
t('agencyNamesOf and agencySlugsOf', () => {
    assert.deepEqual(agencyNamesOf(raw()), ['National Highway Traffic Safety Administration', 'Transportation Department']);
    assert.ok(agencySlugsOf(raw()).includes('transportation-department'));
});
t('matchesFilters default empty input keeps every document', () => {
    assert.equal(matchesFilters(normalizeDocument(raw()), {}), true);
});
t('document type, keyword, and significant filters', () => {
    const d = normalizeDocument(raw());
    assert.equal(matchesFilters(d, { documentTypes: ['PRORULE'] }), true);
    assert.equal(matchesFilters(d, { documentTypes: ['RULE'] }), false);
    assert.equal(matchesFilters(d, { keyword: 'emergency braking' }), true);
    assert.equal(matchesFilters(d, { keyword: 'fisheries' }), false);
    assert.equal(matchesFilters(d, { significantOnly: true }), true);
    const notice = normalizeDocument(raw({ significant: false, type: 'Notice', document_number: 'x' }));
    assert.equal(matchesFilters(notice, { significantOnly: true }), false);
});
t('agency filter matches slug, name, and EPA-style aliases', () => {
    const d = normalizeDocument(raw());
    assert.equal(agencyMatches(d, 'transportation-department'), true);
    assert.equal(agencyMatches(d, 'Transportation Department'), true);
    assert.equal(agencyMatches(d, 'DOT'), true);
    assert.equal(agencyMatches(d, 'EPA'), false);
    const epa = normalizeDocument(raw({
        document_number: 'epa-1',
        agencies: [{ name: 'Environmental Protection Agency', slug: 'environmental-protection-agency' }],
        agency_names: ['Environmental Protection Agency'],
    }));
    assert.equal(agencyMatches(epa, 'EPA'), true);
    assert.equal(agencyMatches(epa, 'environmental-protection-agency'), true);
    assert.ok(AGENCY_ALIASES.epa.length >= 1);
});
t('applyFilters caps maxResults at default 50', () => {
    const docs = Array.from({ length: 80 }, (_, i) => normalizeDocument(raw({ document_number: `2026-${i}` })));
    const out = applyFilters(docs, {}, { maxResults: 50 });
    assert.equal(out.matched, 80);
    assert.equal(out.documents.length, 50);
    assert.equal(out.truncated, true);
});
t('TYPE_TO_CODE covers the four official types', () => {
    assert.deepEqual(Object.values(TYPE_TO_CODE).sort(), ['NOTICE', 'PRESDOCU', 'PRORULE', 'RULE']);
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
            assert.deepEqual(await getJson(url, { retries: 0, timeoutMs: 2000 }), { ok: true });
        } finally { server.close(); }
    });
    await t('getJson retries 500 then succeeds', async () => {
        let hits = 0;
        const { server, url } = await listen((_req, res) => {
            hits++;
            if (hits === 1) { res.writeHead(500); res.end('{}'); return; }
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: true, hits }));
        });
        try {
            const data = await getJson(url, { retries: 2, timeoutMs: 2000 });
            assert.equal(data.ok, true);
            assert.equal(hits, 2);
        } finally { server.close(); }
    });
    await t('getJson honors AbortController per-request timeout', async () => {
        const { server, url } = await listen((_req, res) => {
            setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"late":true}'); }, 4000);
        });
        const t0 = Date.now();
        try {
            let threw = null;
            try { await getJson(url, { retries: 0, timeoutMs: 200 }); } catch (err) { threw = err; }
            assert.ok(threw, 'expected timeout');
            assert.ok(Date.now() - t0 < 2000, `timeout took too long: ${Date.now() - t0}ms`);
        } finally { server.close(); }
    });
    await t('getJson honors an outer AbortController so nothing can hang', async () => {
        const { server, url } = await listen((_req, res) => {
            setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"late":true}'); }, 4000);
        });
        const t0 = Date.now();
        try {
            let threw = null;
            try { await getJson(url, { retries: 0, timeoutMs: 5000, signal: AbortSignal.timeout(200) }); } catch (err) { threw = err; }
            assert.ok(threw, 'expected outer abort');
            assert.ok(Date.now() - t0 < 2000, `outer abort took too long: ${Date.now() - t0}ms`);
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
