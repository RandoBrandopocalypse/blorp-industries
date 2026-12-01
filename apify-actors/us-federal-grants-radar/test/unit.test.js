import assert from 'node:assert/strict';
import http from 'node:http';
import {
    FUNDING_CATEGORIES,
    VALID_OPP_STATUSES,
    DEFAULT_OPP_STATUSES,
    DEFAULT_MAX_RESULTS,
    SEARCH_API,
    FETCH_OPP_API,
    clampInt,
    parseOppStatuses,
    parseFundingCategories,
    resolveFundingCategoryCode,
    fundingCategoryLabel,
    applyDefaults,
    buildSearchBody,
    normalizeDate,
    buildOpportunityUrl,
    stripHtml,
    cleanAward,
    normalizeFundingList,
    normalizeHit,
    mergeDetail,
    matchesAgency,
    looksLikeAgencyCode,
    combineSignals,
    postJson,
} from '../src/main.js';

let n = 0;
const t = (name, fn) => {
    const r = fn();
    if (r && typeof r.then === 'function') {
        return r.then(() => { n++; console.log('ok -', name); });
    }
    n++;
    console.log('ok -', name);
};

const queue = [];
const add = (name, fn) => queue.push(() => t(name, fn));

add('clampInt falls back and clamps', () => {
    assert.equal(clampInt(undefined, 50, 1, 1000), 50);
    assert.equal(clampInt('nope', 50, 1, 1000), 50);
    assert.equal(clampInt(0, 50, 1, 1000), 1);
    assert.equal(clampInt(5000, 50, 1, 1000), 1000);
    assert.equal(clampInt(12.9, 50, 1, 1000), 12);
});

add('parseOppStatuses defaults to posted', () => {
    assert.deepEqual(parseOppStatuses(undefined), ['posted']);
    assert.deepEqual(parseOppStatuses(null), ['posted']);
    assert.deepEqual(parseOppStatuses(''), ['posted']);
    assert.deepEqual(parseOppStatuses('bogus'), ['posted']);
    assert.deepEqual(DEFAULT_OPP_STATUSES, ['posted']);
});

add('parseOppStatuses accepts string, pipes, commas, and arrays', () => {
    assert.deepEqual(parseOppStatuses('forecasted'), ['forecasted']);
    assert.deepEqual(parseOppStatuses('forecasted|posted'), ['forecasted', 'posted']);
    assert.deepEqual(parseOppStatuses('posted, forecasted, posted'), ['posted', 'forecasted']);
    assert.deepEqual(parseOppStatuses(['FORECASTED', 'posted']), ['forecasted', 'posted']);
});

add('parseOppStatuses drops invalid and keeps unique valid ones', () => {
    assert.deepEqual(parseOppStatuses(['posted', 'closed', 'nope', 'archived']), ['posted', 'closed', 'archived']);
    for (const s of VALID_OPP_STATUSES) assert.ok(parseOppStatuses(s).includes(s));
});

add('resolveFundingCategoryCode maps codes and names', () => {
    assert.equal(resolveFundingCategoryCode('hl'), 'HL');
    assert.equal(resolveFundingCategoryCode('Health'), 'HL');
    assert.equal(resolveFundingCategoryCode('Science and Technology and other Research and Development'), 'ST');
    assert.equal(resolveFundingCategoryCode('Education'), 'ED');
    assert.equal(resolveFundingCategoryCode('energy'), 'EN');
    assert.equal(resolveFundingCategoryCode(''), '');
    assert.equal(resolveFundingCategoryCode('not a category'), '');
    assert.equal(resolveFundingCategoryCode('XYZ'), 'XYZ');
});

add('parseFundingCategories dedupes codes and names', () => {
    assert.deepEqual(parseFundingCategories(undefined), []);
    assert.deepEqual(parseFundingCategories('HL|Health,ST'), ['HL', 'ST']);
    assert.deepEqual(parseFundingCategories(['education', 'ED']), ['ED']);
});

add('fundingCategoryLabel uses official names', () => {
    assert.equal(fundingCategoryLabel('HL'), 'Health');
    assert.equal(fundingCategoryLabel('ST'), FUNDING_CATEGORIES.ST);
    assert.ok(Object.keys(FUNDING_CATEGORIES).length >= 20);
});

add('applyDefaults uses empty/default input {} correctly', () => {
    const d = applyDefaults({});
    assert.equal(d.keyword, '');
    assert.equal(d.agency, '');
    assert.deepEqual(d.oppStatuses, ['posted']);
    assert.deepEqual(d.fundingCategories, []);
    assert.equal(d.maxResults, DEFAULT_MAX_RESULTS);
    assert.equal(d.enrichDetails, true);
    assert.equal(d.sortBy, 'openDate|desc');
});

add('applyDefaults trims and clamps user input', () => {
    const d = applyDefaults({
        keyword: '  cybersecurity  ',
        agency: ' NSF ',
        oppStatuses: 'forecasted|posted',
        fundingCategories: ['Health'],
        maxResults: 0,
        enrichDetails: false,
    });
    assert.equal(d.keyword, 'cybersecurity');
    assert.equal(d.agency, 'NSF');
    assert.deepEqual(d.oppStatuses, ['forecasted', 'posted']);
    assert.deepEqual(d.fundingCategories, ['HL']);
    assert.equal(d.maxResults, 1);
    assert.equal(d.enrichDetails, false);
});

add('buildSearchBody includes only provided filters', () => {
    const empty = buildSearchBody({ oppStatuses: ['posted'], rows: 50, startRecordNum: 0, sortBy: 'openDate|desc' });
    assert.equal(empty.oppStatuses, 'posted');
    assert.equal(empty.rows, 50);
    assert.equal(empty.startRecordNum, 0);
    assert.equal(empty.sortBy, 'openDate|desc');
    assert.ok(!('keyword' in empty));
    assert.ok(!('agencies' in empty));
    assert.ok(!('fundingCategories' in empty));

    const full = buildSearchBody({
        keyword: 'AI',
        oppStatuses: ['posted', 'forecasted'],
        fundingCategories: ['HL', 'ST'],
        agencies: 'HHS-NIH11',
        rows: 25,
        startRecordNum: 25,
        sortBy: 'openDate|desc',
    });
    assert.equal(full.keyword, 'AI');
    assert.equal(full.oppStatuses, 'posted|forecasted');
    assert.equal(full.fundingCategories, 'HL|ST');
    assert.equal(full.agencies, 'HHS-NIH11');
    assert.equal(full.startRecordNum, 25);
});

add('normalizeDate handles MM/DD/YYYY, ISO, and Grants.gov stamps', () => {
    assert.equal(normalizeDate('10/29/2024'), '2024-10-29');
    assert.equal(normalizeDate('1/7/2028'), '2028-01-07');
    assert.equal(normalizeDate('2024-10-29'), '2024-10-29');
    assert.equal(normalizeDate('2024-10-29-00-00-00'), '2024-10-29');
    assert.equal(normalizeDate(''), '');
    assert.equal(normalizeDate(null), '');
});

add('buildOpportunityUrl uses the official Grants.gov detail path', () => {
    assert.equal(buildOpportunityUrl('356893'), 'https://www.grants.gov/search-results-detail/356893');
    assert.equal(buildOpportunityUrl(''), '');
    assert.equal(buildOpportunityUrl(null), '');
});

add('stripHtml and cleanAward tidy detail fields', () => {
    assert.equal(stripHtml('<p>Hello <b>world</b> &amp; friends</p>'), 'Hello world & friends');
    assert.equal(cleanAward('none'), null);
    assert.equal(cleanAward('None'), null);
    assert.equal(cleanAward('$1,250,000'), 1250000);
    assert.equal(cleanAward(null), null);
});

add('normalizeHit maps official search2 oppHits fields', () => {
    const rec = normalizeHit({
        id: 356893,
        number: 'PAR-25-144',
        title: 'Dissemination and Implementation Research in Health',
        agencyCode: 'HHS-NIH11',
        agency: 'National Institutes of Health',
        openDate: '10/29/2024',
        closeDate: '01/07/2028',
        oppStatus: 'posted',
        docType: 'synopsis',
        cfdaList: ['93.279', '93.242'],
    });
    assert.equal(rec.opportunityId, '356893');
    assert.equal(rec.opportunityNumber, 'PAR-25-144');
    assert.equal(rec.title, 'Dissemination and Implementation Research in Health');
    assert.equal(rec.agency, 'National Institutes of Health');
    assert.equal(rec.agencyCode, 'HHS-NIH11');
    assert.equal(rec.status, 'posted');
    assert.equal(rec.openDate, '2024-10-29');
    assert.equal(rec.closeDate, '2028-01-07');
    assert.equal(rec.opportunityUrl, 'https://www.grants.gov/search-results-detail/356893');
    assert.deepEqual(rec.cfdaList, ['93.279', '93.242']);
    assert.equal(rec.source, 'grants.gov');
    assert.equal(rec.fundingCategory, '');
});

add('normalizeHit handles forecasted records with a blank close date', () => {
    const rec = normalizeHit({
        id: '355824',
        number: 'MP-CPI-25-001',
        title: 'Making America Healthy Again by Addressing Dementia Disparities',
        agencyCode: 'HHS-OPHS',
        agency: 'Office of the Assistant Secretary for Health',
        openDate: '08/01/2024',
        closeDate: '',
        oppStatus: 'forecasted',
    });
    assert.equal(rec.status, 'forecasted');
    assert.equal(rec.closeDate, '');
    assert.equal(rec.openDate, '2024-08-01');
});

add('mergeDetail fills funding category and awards from fetchOpportunity', () => {
    const base = normalizeHit({
        id: '356893',
        number: 'PAR-25-144',
        title: 'Example',
        agencyCode: 'HHS-NIH11',
        agency: 'National Institutes of Health',
        openDate: '10/29/2024',
        closeDate: '01/07/2028',
        oppStatus: 'posted',
    });
    const merged = mergeDetail(base, {
        opportunityCategory: { category: 'D', description: 'Discretionary' },
        synopsis: {
            awardCeiling: 'none',
            awardFloor: '10000',
            costSharing: false,
            agencyContactEmail: 'grantsinfo@nih.gov',
            fundingDescLinkUrl: 'http://grants.nih.gov/grants/guide/pa-files/PAR-25-144.html',
            archiveDateStr: '2028-02-12-00-00-00',
            synopsisDesc: '<p>Identify, develop, and/or test strategies.</p>',
            fundingActivityCategories: [
                { id: 'ED', description: 'Education' },
                { id: 'HL', description: 'Health' },
            ],
        },
    });
    assert.deepEqual(merged.fundingCategories, ['ED', 'HL']);
    assert.equal(merged.fundingCategory, 'Education; Health');
    assert.equal(merged.awardCeiling, null);
    assert.equal(merged.awardFloor, 10000);
    assert.equal(merged.costSharing, false);
    assert.equal(merged.opportunityCategory, 'Discretionary');
    assert.equal(merged.agencyContactEmail, 'grantsinfo@nih.gov');
    assert.equal(merged.archiveDate, '2028-02-12');
    assert.equal(merged.summary, 'Identify, develop, and/or test strategies.');
});

add('matchesAgency accepts code, prefix, and name fragments', () => {
    const rec = {
        agencyCode: 'HHS-NIH11',
        agency: 'National Institutes of Health',
    };
    assert.equal(matchesAgency(rec, ''), true);
    assert.equal(matchesAgency(rec, 'HHS-NIH11'), true);
    assert.equal(matchesAgency(rec, 'HHS'), true);
    assert.equal(matchesAgency(rec, 'NIH'), true);
    assert.equal(matchesAgency(rec, 'national institutes of health'), true);
    assert.equal(matchesAgency(rec, 'National Institutes'), true);
    assert.equal(matchesAgency(rec, 'NSF'), false);
    assert.equal(matchesAgency(rec, 'Department of Energy'), false);
});

add('looksLikeAgencyCode distinguishes codes from names', () => {
    assert.equal(looksLikeAgencyCode('HHS-NIH11'), true);
    assert.equal(looksLikeAgencyCode('NSF'), true);
    assert.equal(looksLikeAgencyCode('National Science Foundation'), false);
    assert.equal(looksLikeAgencyCode(''), false);
});

add('combineSignals aborts when any input signal aborts', () => {
    const a = new AbortController();
    const b = new AbortController();
    const combined = combineSignals([a.signal, b.signal]);
    assert.equal(combined.aborted, false);
    b.abort(new Error('boom'));
    assert.equal(combined.aborted, true);
});

add('SEARCH_API and FETCH_OPP_API are the official zero-auth endpoints', () => {
    assert.equal(SEARCH_API, 'https://api.grants.gov/v1/api/search2');
    assert.equal(FETCH_OPP_API, 'https://api.grants.gov/v1/api/fetchOpportunity');
});

add('postJson retries on 500 and honors AbortController timeout', async () => {
    let hits = 0;
    const server = http.createServer((req, res) => {
        hits++;
        if (hits < 3) {
            res.writeHead(500);
            res.end('nope');
            return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ errorcode: 0, data: { ok: true, hits } }));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    try {
        const data = await postJson(`http://127.0.0.1:${port}/search2`, { rows: 1 }, { retries: 2, timeoutMs: 2000 });
        assert.equal(data.data.ok, true);
        assert.equal(hits, 3);
    } finally {
        server.close();
    }
});

add('postJson times out with AbortSignal and sets timedOut', async () => {
    const server = http.createServer(() => { /* never reply */ });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    try {
        let caught;
        try {
            await postJson(`http://127.0.0.1:${port}/hang`, {}, { retries: 0, timeoutMs: 80 });
        } catch (err) {
            caught = err;
        }
        assert.ok(caught, 'expected timeout');
        assert.equal(caught.timedOut, true);
    } finally {
        server.close();
    }
});

add('exported constants and default input are well-formed', () => {
    const blob = JSON.stringify({
        SEARCH_API, FETCH_OPP_API, FUNDING_CATEGORIES, VALID_OPP_STATUSES, applyDefaults: applyDefaults({}),
    });
});

for (const step of queue) await step();
console.log(`\n${n} tests passed`);
