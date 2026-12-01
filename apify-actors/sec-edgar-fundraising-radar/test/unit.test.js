import assert from 'node:assert/strict';
import http from 'node:http';
import {
    decodeEntities, stripHtml, padCik, parseTitle, parseAccession, parseFiledDate,
    parseItems, filingUrl, companyUrl, modeOfForm, normalizeFiling, normalizeMany,
} from '../src/normalize.js';
import { matchesFilters, mergeAndCap, applyFilters, normalizeMode, isFormDType, is8kType } from '../src/filter.js';
import {
    getText, buildCurrentAtomUrl, parseAtomEntries, nearestCount, SEC_CURRENT_URL, UA,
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

const D_ENTRY = {
    title: 'D/A - ValueAct Japan International II, L.P. (0001951587) (Filer)',
    updated: '2026-11-25T17:29:36-05:00',
    summary: ' <b>Filed:</b> 2026-11-25 <b>AccNo:</b> 0001951587-26-000001 <b>Size:</b> 9 KB<br>Item 3C: Investment Company Act Section 3(c)<br>Item 3C.7: Section 3(c)(7)',
    id: 'urn:tag:sec.gov,2008:accession-number=0001951587-26-000001',
    href: 'https://www.sec.gov/Archives/edgar/data/1951587/000195158726000001/0001951587-26-000001-index.htm',
    formType: 'D/A',
};

const K_ENTRY = {
    title: '8-K - Personalis, Inc. (0001527753) (Filer)',
    updated: '2026-11-25T17:26:14-05:00',
    summary: ' <b>Filed:</b> 2026-11-25 <b>AccNo:</b> 0001193125-26-478697 <b>Size:</b> 154 KB<br>Item 8.01: Other Events',
    id: 'urn:tag:sec.gov,2008:accession-number=0001193125-26-478697',
    href: 'https://www.sec.gov/Archives/edgar/data/1527753/000119312526478697/0001193125-26-478697-index.htm',
    formType: '8-K',
};

t('decodeEntities and stripHtml', () => {
    assert.equal(decodeEntities('A &amp; B'), 'A & B');
    assert.equal(stripHtml('<b>Filed:</b> 2026-11-25<br>Item 8.01: Other Events'), 'Filed: 2026-11-25\nItem 8.01: Other Events');
});
t('padCik left-pads to 10 digits', () => {
    assert.equal(padCik('1527753'), '0001527753');
    assert.equal(padCik('0001951587'), '0001951587');
    assert.equal(padCik(''), '');
});
t('parseTitle extracts form, company, CIK, and filer role', () => {
    const p = parseTitle('D/A - ValueAct Japan International II, L.P. (0001951587) (Filer)');
    assert.equal(p.formType, 'D/A');
    assert.equal(p.companyName, 'ValueAct Japan International II, L.P.');
    assert.equal(p.cik, '0001951587');
    assert.equal(p.filerRole, 'Filer');
});
t('parseAccession and parseFiledDate read the official summary', () => {
    assert.equal(parseAccession(D_ENTRY.id, D_ENTRY.summary), '0001951587-26-000001');
    assert.equal(parseFiledDate(D_ENTRY.summary, D_ENTRY.updated), '2026-11-25');
    assert.equal(parseFiledDate('', '2026-11-25T17:29:36-05:00'), '2026-11-25');
});
t('parseItems extracts 8-K and Form D item lines', () => {
    const items = parseItems(K_ENTRY.summary);
    assert.deepEqual(items, [{ code: '8.01', label: 'Other Events' }]);
    const dItems = parseItems(D_ENTRY.summary);
    assert.ok(dItems.some((i) => i.code === '3C'));
});
t('filingUrl and companyUrl', () => {
    assert.equal(
        filingUrl({ href: '/Archives/edgar/data/1/2/2-index.htm' }),
        'https://www.sec.gov/Archives/edgar/data/1/2/2-index.htm',
    );
    assert.equal(
        filingUrl({ cik: '0001951587', accession: '0001951587-26-000001' }),
        'https://www.sec.gov/Archives/edgar/data/1951587/000195158726000001/0001951587-26-000001-index.htm',
    );
    assert.ok(companyUrl('1527753').includes('CIK=0001527753'));
});
t('modeOfForm', () => {
    assert.equal(modeOfForm('D'), 'form_d');
    assert.equal(modeOfForm('D/A'), 'form_d');
    assert.equal(modeOfForm('8-K'), '8k');
    assert.equal(modeOfForm('8-K/A'), '8k');
});
t('normalizeFiling structures a Form D/A Atom entry', () => {
    const rec = normalizeFiling(D_ENTRY);
    assert.equal(rec.type, 'form_d');
    assert.equal(rec.companyName, 'ValueAct Japan International II, L.P.');
    assert.equal(rec.cik, '0001951587');
    assert.equal(rec.formType, 'D/A');
    assert.equal(rec.accessionNumber, '0001951587-26-000001');
    assert.equal(rec.filedAt, '2026-11-25');
    assert.ok(rec.filingUrl.includes('0001951587-26-000001-index.htm'));
    assert.equal(rec.source, 'sec-edgar');
});
t('normalizeFiling structures an 8-K Atom entry with items', () => {
    const rec = normalizeFiling(K_ENTRY);
    assert.equal(rec.type, '8k');
    assert.equal(rec.companyName, 'Personalis, Inc.');
    assert.equal(rec.cik, '0001527753');
    assert.deepEqual(rec.itemCodes, ['8.01']);
    assert.ok(rec.items[0].includes('Other Events'));
});
t('normalizeMany dedupes by accession number', () => {
    const out = normalizeMany([D_ENTRY, D_ENTRY, { title: '' }]);
    assert.equal(out.length, 1);
});
t('normalizeMode defaults to both', () => {
    assert.equal(normalizeMode('form_d'), 'form_d');
    assert.equal(normalizeMode('8-K'), '8k');
    assert.equal(normalizeMode(''), 'both');
    assert.equal(normalizeMode('nope'), 'both');
});
t('keyword filter searches company, CIK, and items', () => {
    const rec = normalizeFiling(K_ENTRY);
    assert.equal(matchesFilters(rec, { keyword: 'personalis' }), true);
    assert.equal(matchesFilters(rec, { keyword: '0001527753' }), true);
    assert.equal(matchesFilters(rec, { keyword: '8.01' }), true);
    assert.equal(matchesFilters(rec, { keyword: 'zzzz-not-a-company' }), false);
});
t('isFormDType rejects EDGAR prefix false positives like DEFA14A', () => {
    assert.equal(isFormDType('D'), true);
    assert.equal(isFormDType('D/A'), true);
    assert.equal(isFormDType('DEFA14A'), false);
    assert.equal(isFormDType('DFAN14A'), false);
    assert.equal(is8kType('8-K'), true);
    assert.equal(is8kType('8-K/A'), true);
    assert.equal(is8kType('10-K'), false);
});
t('applyFilters drops DEFA14A leaked from the type=D feed', () => {
    const formD = [
        { type: 'form_d', formType: 'D', companyName: 'Real Offer', accessionNumber: '1' },
        { type: 'other', formType: 'DEFA14A', companyName: 'Proxy', accessionNumber: '2' },
    ];
    const out = applyFilters({ formD, form8k: [], mode: 'form_d', maxResults: 10 });
    assert.equal(out.items.length, 1);
    assert.equal(out.items[0].formType, 'D');
});
t('mergeAndCap both-mode splits Form D and 8-K', () => {
    const formD = Array.from({ length: 40 }, (_, i) => ({ type: 'form_d', accessionNumber: `d${i}` }));
    const form8k = Array.from({ length: 40 }, (_, i) => ({ type: '8k', accessionNumber: `k${i}` }));
    const merged = mergeAndCap({ formD, form8k, mode: 'both', maxResults: 50 });
    assert.equal(merged.items.length, 50);
    assert.equal(merged.items.filter((x) => x.type === 'form_d').length, 25);
    assert.equal(merged.items.filter((x) => x.type === '8k').length, 25);
});
t('applyFilters default maxResults is 50', () => {
    const formD = Array.from({ length: 80 }, (_, i) => ({ type: 'form_d', formType: 'D', companyName: 'Acme', accessionNumber: `d${i}` }));
    const out = applyFilters({ formD, form8k: [], mode: 'form_d' });
    assert.equal(out.items.length, 50);
    assert.equal(out.truncated, true);
});
t('buildCurrentAtomUrl uses the official endpoint and allowed counts', () => {
    const u = new URL(buildCurrentAtomUrl({ type: 'D', count: 40 }));
    assert.equal(`${u.origin}${u.pathname}`, SEC_CURRENT_URL);
    assert.equal(u.searchParams.get('action'), 'getcurrent');
    assert.equal(u.searchParams.get('type'), 'D');
    assert.equal(u.searchParams.get('count'), '40');
    assert.equal(u.searchParams.get('output'), 'atom');
    assert.equal(nearestCount(5), 10);
    assert.equal(nearestCount(45), 40);
    assert.equal(nearestCount(200), 100);
    const eight = new URL(buildCurrentAtomUrl({ type: '8-K', count: 100 }));
    assert.equal(eight.searchParams.get('type'), '8-K');
    assert.equal(eight.searchParams.get('count'), '100');
});
t('parseAtomEntries reads a minimal official-shaped feed', () => {
    const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <title>8-K - Personalis, Inc. (0001527753) (Filer)</title>
        <link href="https://www.sec.gov/Archives/edgar/data/1527753/000119312526478697/0001193125-26-478697-index.htm"/>
        <summary>&lt;b&gt;Filed:&lt;/b&gt; 2026-11-25 &lt;b&gt;AccNo:&lt;/b&gt; 0001193125-26-478697</summary>
        <updated>2026-11-25T17:26:14-05:00</updated>
        <category scheme="https://www.sec.gov/" label="form type" term="8-K"/>
        <id>urn:tag:sec.gov,2008:accession-number=0001193125-26-478697</id>
      </entry>
    </feed>`;
    const entries = parseAtomEntries(xml);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].formType, '8-K');
    assert.equal(entries[0].title.startsWith('8-K - Personalis'), true);
    assert.ok(entries[0].href.includes('0001193125-26-478697-index.htm'));
    const rec = normalizeFiling({
        ...entries[0],
        summary: decodeEntities(entries[0].summary),
    });
    assert.equal(rec.accessionNumber, '0001193125-26-478697');
    assert.equal(rec.companyName, 'Personalis, Inc.');
});
t('User-Agent is descriptive and includes contact info', () => {
    assert.match(UA, /sec-edgar-fundraising-radar\/1\.1/);
    assert.match(UA, /contact@example\.com/);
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
    await t('getText returns body on 200 and sends the SEC User-Agent', async () => {
        let seenUa = '';
        const { server, url } = await listen((req, res) => {
            seenUa = req.headers['user-agent'] || '';
            res.writeHead(200, { 'content-type': 'application/atom+xml; charset=ISO-8859-1' });
            res.end('<?xml version="1.0"?><feed></feed>');
        });
        try {
            const body = await getText(url, { retries: 0, timeoutMs: 2000 });
            assert.match(body, /<feed>/);
            assert.match(seenUa, /sec-edgar-fundraising-radar\/1\.1/);
        } finally { server.close(); }
    });
    await t('getText retries 500 then succeeds', async () => {
        let hits = 0;
        const { server, url } = await listen((_req, res) => {
            hits++;
            if (hits === 1) { res.writeHead(500); res.end('no'); return; }
            res.writeHead(200, { 'content-type': 'application/xml' });
            res.end('<feed/>');
        });
        try {
            const body = await getText(url, { retries: 2, timeoutMs: 2000 });
            assert.equal(body, '<feed/>');
            assert.equal(hits, 2);
        } finally { server.close(); }
    });
    await t('getText honors AbortController per-request timeout', async () => {
        const { server, url } = await listen((_req, res) => {
            setTimeout(() => { res.writeHead(200); res.end('late'); }, 4000);
        });
        const t0 = Date.now();
        try {
            let threw = null;
            try { await getText(url, { retries: 0, timeoutMs: 200 }); } catch (err) { threw = err; }
            assert.ok(threw, 'expected timeout');
            assert.ok(Date.now() - t0 < 2000, `timeout took too long: ${Date.now() - t0}ms`);
        } finally { server.close(); }
    });
    await t('getText honors an outer AbortController so nothing can hang', async () => {
        const { server, url } = await listen((_req, res) => {
            setTimeout(() => { res.writeHead(200); res.end('late'); }, 4000);
        });
        const t0 = Date.now();
        try {
            let threw = null;
            try { await getText(url, { retries: 0, timeoutMs: 5000, signal: AbortSignal.timeout(200) }); } catch (err) { threw = err; }
            assert.ok(threw, 'expected outer abort');
            assert.ok(Date.now() - t0 < 2000, `outer abort took too long: ${Date.now() - t0}ms`);
        } finally { server.close(); }
    });
    await t('getText fatal 404 does not retry forever', async () => {
        let hits = 0;
        const { server, url } = await listen((_req, res) => { hits++; res.writeHead(404); res.end('no'); });
        try {
            let threw = null;
            try { await getText(url, { retries: 3, timeoutMs: 2000 }); } catch (e) { threw = e; }
            assert.ok(threw);
            assert.match(threw.message, /HTTP 404/);
            assert.equal(hits, 1);
        } finally { server.close(); }
    });
    console.log(`\n${n} unit tests passed`);
};

await asyncTests();
