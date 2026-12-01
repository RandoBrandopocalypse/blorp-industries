import assert from 'node:assert/strict';
import http from 'node:http';
import {
    SEARCH_API, STUDY_URL_PREFIX, DEFAULT_STATUSES, DEFAULT_MAX_RESULTS,
    VALID_STATUSES, PHASES, SEARCH_FIELDS,
    clampInt, parseStatuses, normalizePhaseToken, parsePhases, phasesToAggFilters,
    normalizeCountry, applyDefaults, buildSearchParams, buildSearchUrl, buildStudyUrl,
    normalizeStudy, combineSignals, getJson,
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
    assert.equal(clampInt(5000, 50, 1, 1000), 1000);
});

add('parseStatuses defaults to RECRUITING', () => {
    assert.deepEqual(parseStatuses(undefined), ['RECRUITING']);
    assert.deepEqual(parseStatuses(''), ['RECRUITING']);
    assert.deepEqual(parseStatuses('bogus'), ['RECRUITING']);
    assert.deepEqual(DEFAULT_STATUSES, ['RECRUITING']);
});

add('parseStatuses accepts pipes, commas, arrays, and aliases with spaces', () => {
    assert.deepEqual(parseStatuses('recruiting, completed'), ['RECRUITING', 'COMPLETED']);
    assert.deepEqual(parseStatuses(['NOT YET RECRUITING', 'RECRUITING']), ['NOT_YET_RECRUITING', 'RECRUITING']);
    assert.ok(VALID_STATUSES.includes('ENROLLING_BY_INVITATION'));
});

add('normalizePhaseToken maps numbers, names, and roman numerals', () => {
    assert.equal(normalizePhaseToken('3'), 'PHASE3');
    assert.equal(normalizePhaseToken('Phase 3'), 'PHASE3');
    assert.equal(normalizePhaseToken('PHASE_3'), 'PHASE3');
    assert.equal(normalizePhaseToken('PHASEIII'), 'PHASE3');
    assert.equal(normalizePhaseToken('early phase 1'), 'EARLY_PHASE1');
    assert.equal(normalizePhaseToken('0'), 'EARLY_PHASE1');
    assert.equal(normalizePhaseToken(''), '');
    assert.equal(normalizePhaseToken('not a phase'), '');
});

add('parsePhases dedupes and phasesToAggFilters uses official digits', () => {
    assert.deepEqual(parsePhases(undefined), []);
    assert.deepEqual(parsePhases('3,PHASE3,Phase 2'), ['PHASE3', 'PHASE2']);
    assert.deepEqual(phasesToAggFilters(['PHASE3', 'EARLY_PHASE1']), ['3', '0']);
    assert.equal(PHASES.PHASE3.agg, '3');
});

add('normalizeCountry expands common aliases', () => {
    assert.equal(normalizeCountry('US'), 'United States');
    assert.equal(normalizeCountry('usa'), 'United States');
    assert.equal(normalizeCountry('UK'), 'United Kingdom');
    assert.equal(normalizeCountry('Germany'), 'Germany');
    assert.equal(normalizeCountry(''), '');
});

add('applyDefaults uses empty/default input {} correctly', () => {
    const d = applyDefaults({});
    assert.equal(d.condition, '');
    assert.equal(d.intervention, '');
    assert.equal(d.sponsor, '');
    assert.deepEqual(d.status, ['RECRUITING']);
    assert.deepEqual(d.phase, []);
    assert.equal(d.country, '');
    assert.equal(d.maxResults, DEFAULT_MAX_RESULTS);
    assert.equal(d.sort, 'LastUpdatePostDate:desc');
});

add('applyDefaults trims and normalizes user input', () => {
    const d = applyDefaults({
        condition: '  diabetes  ',
        intervention: ' pembrolizumab ',
        sponsor: ' Pfizer ',
        status: 'recruiting|not yet recruiting',
        phase: ['3', 'PHASE2'],
        country: 'US',
        maxResults: 0,
    });
    assert.equal(d.condition, 'diabetes');
    assert.equal(d.intervention, 'pembrolizumab');
    assert.equal(d.sponsor, 'Pfizer');
    assert.deepEqual(d.status, ['RECRUITING', 'NOT_YET_RECRUITING']);
    assert.deepEqual(d.phase, ['PHASE3', 'PHASE2']);
    assert.equal(d.country, 'United States');
    assert.equal(d.maxResults, 1);
});

add('buildSearchUrl encodes official v2 query params', () => {
    const empty = buildSearchUrl(applyDefaults({}));
    assert.ok(empty.startsWith(`${SEARCH_API}?`));
    const u = new URL(empty);
    assert.equal(u.searchParams.get('filter.overallStatus'), 'RECRUITING');
    assert.equal(u.searchParams.get('pageSize'), '50');
    assert.equal(u.searchParams.get('countTotal'), 'true');
    assert.equal(u.searchParams.get('fields'), SEARCH_FIELDS);
    assert.equal(u.searchParams.get('sort'), 'LastUpdatePostDate:desc');
    assert.equal(u.searchParams.get('query.cond'), null);

    const full = new URL(buildSearchUrl(applyDefaults({
        condition: 'diabetes',
        intervention: 'metformin',
        sponsor: 'Pfizer',
        phase: '3',
        country: 'US',
        maxResults: 25,
    })));
    // buildSearchUrl uses pageSize from opts, not maxResults — pass pageSize separately in fetch.
    const full2 = new URL(buildSearchUrl({
        ...applyDefaults({ condition: 'diabetes', intervention: 'metformin', sponsor: 'Pfizer', phase: '3', country: 'US' }),
        pageSize: 25,
    }));
    assert.equal(full2.searchParams.get('query.cond'), 'diabetes');
    assert.equal(full2.searchParams.get('query.intr'), 'metformin');
    assert.equal(full2.searchParams.get('query.spons'), 'Pfizer');
    assert.equal(full2.searchParams.get('query.locn'), 'United States');
    assert.equal(full2.searchParams.get('aggFilters'), 'phase:3');
    assert.equal(full2.searchParams.get('pageSize'), '25');
});

add('buildSearchParams uses query.term OR for multiple phases', () => {
    const p = buildSearchParams({ phase: ['PHASE2', 'PHASE3'], status: ['RECRUITING'] });
    const term = p.get('query.term');
    assert.ok(term.includes('AREA[Phase]PHASE2'));
    assert.ok(term.includes('AREA[Phase]PHASE3'));
    assert.ok(term.includes(' OR '));
    assert.equal(p.get('aggFilters'), null);
});

add('buildStudyUrl uses the official study path', () => {
    assert.equal(buildStudyUrl('NCT03876223'), 'https://clinicaltrials.gov/study/NCT03876223');
    assert.equal(buildStudyUrl(''), '');
    assert.equal(STUDY_URL_PREFIX, 'https://clinicaltrials.gov/study/');
});

add('normalizeStudy maps official protocolSection fields', () => {
    const rec = normalizeStudy({
        protocolSection: {
            identificationModule: { nctId: 'NCT04750070', briefTitle: 'Management of Shock in Children' },
            statusModule: {
                overallStatus: 'RECRUITING',
                startDateStruct: { date: '2021-08-17' },
                completionDateStruct: { date: '2025-11-30' },
            },
            sponsorCollaboratorsModule: {
                leadSponsor: { name: 'icddr,b', class: 'OTHER' },
            },
            conditionsModule: { conditions: ['Shock Hypovolemic', 'Shock, Septic'] },
            designModule: { phases: ['PHASE3'], enrollmentInfo: { count: 135 } },
            armsInterventionsModule: {
                interventions: [
                    { type: 'DRUG', name: 'Blood and Dopamine' },
                    { type: 'DRUG', name: 'Blood and adrenaline' },
                ],
            },
            contactsLocationsModule: {
                locations: [
                    { facility: 'Icddr,B', country: 'Bangladesh' },
                    { facility: 'Site 2', country: 'Bangladesh' },
                    { facility: 'Site 3', country: 'India' },
                ],
            },
        },
    });
    assert.equal(rec.nctId, 'NCT04750070');
    assert.equal(rec.briefTitle, 'Management of Shock in Children');
    assert.equal(rec.status, 'RECRUITING');
    assert.deepEqual(rec.phases, ['PHASE3']);
    assert.equal(rec.leadSponsor, 'icddr,b');
    assert.equal(rec.sponsorClass, 'OTHER');
    assert.deepEqual(rec.conditions, ['Shock Hypovolemic', 'Shock, Septic']);
    assert.deepEqual(rec.interventions, ['Blood and Dopamine', 'Blood and adrenaline']);
    assert.equal(rec.enrollmentCount, 135);
    assert.equal(rec.startDate, '2021-08-17');
    assert.equal(rec.completionDate, '2025-11-30');
    assert.equal(rec.locationsCount, 3);
    assert.deepEqual(rec.countries, ['Bangladesh', 'India']);
    assert.equal(rec.studyUrl, 'https://clinicaltrials.gov/study/NCT04750070');
    assert.equal(rec.source, 'clinicaltrials.gov');
});

add('normalizeStudy handles observational studies with no phase or interventions', () => {
    const rec = normalizeStudy({
        protocolSection: {
            identificationModule: { nctId: 'NCT03876223', briefTitle: 'WISE Pre-HFpEF' },
            statusModule: { overallStatus: 'RECRUITING' },
            sponsorCollaboratorsModule: { leadSponsor: { name: 'Cedars-Sinai Medical Center', class: 'OTHER' } },
            designModule: { enrollmentInfo: { count: 180 } },
            contactsLocationsModule: { locations: [{ country: 'United States' }] },
        },
    });
    assert.deepEqual(rec.phases, []);
    assert.deepEqual(rec.interventions, []);
    assert.equal(rec.enrollmentCount, 180);
    assert.equal(rec.locationsCount, 1);
    assert.deepEqual(rec.countries, ['United States']);
});

add('combineSignals aborts when any input signal aborts', () => {
    const a = new AbortController();
    const b = new AbortController();
    const combined = combineSignals([a.signal, b.signal]);
    b.abort(new Error('boom'));
    assert.equal(combined.aborted, true);
});

add('getJson retries on 500 and honors AbortController timeout', async () => {
    let hits = 0;
    const server = http.createServer((req, res) => {
        hits++;
        if (hits < 3) {
            res.writeHead(500);
            res.end('nope');
            return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ studies: [{ ok: true, hits }] }));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    try {
        const data = await getJson(`http://127.0.0.1:${port}/studies`, { retries: 2, timeoutMs: 2000 });
        assert.equal(data.studies[0].ok, true);
        assert.equal(hits, 3);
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

add('official endpoint are official', () => {
    assert.equal(SEARCH_API, 'https://clinicaltrials.gov/api/v2/studies');
    const blob = JSON.stringify({ SEARCH_API, applyDefaults: applyDefaults({}), PHASES, VALID_STATUSES });
});

for (const step of queue) await step();
console.log(`\n${n} tests passed`);
