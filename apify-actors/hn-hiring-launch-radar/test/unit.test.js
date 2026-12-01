import assert from 'node:assert/strict';
import http from 'node:http';
import {
    decodeEntities, htmlToPlainAndUrls, extractEmails, extractDomain,
    hnItemUrl, pickApplyUrl, remoteFlagFromText, parseHiringHeadline,
    parseJobComment, normalizeShowHn, normalizeJobs, normalizeShowMany,
} from '../src/normalize.js';
import { matchesFilters, mergeAndCap, applyLeadFilters, normalizeMode } from '../src/filter.js';
import {
    getJson, buildShowHnUrl, buildHiringThreadsUrl, itemUrl,
    isHiringThreadTitle, pickLatestHiringThread, HN_SEARCH_URL, HN_ITEM_URL,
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

const hiringHtml = 'Simple Analytics | DevOps Engineer | REMOTE (worldwide, any timezone) | Full-time, 32h | €5,000&#x2F;month | <a href="https:&#x2F;&#x2F;www.simpleanalytics.com&#x2F;jobs&#x2F;devops" rel="nofollow">https:&#x2F;&#x2F;www.simpleanalytics.com&#x2F;jobs&#x2F;devops</a><p>Hi HN, I&#x27;m Adriaan. Email us at careers@simpleanalytics.com';

// ---- decode / html ----
t('decodeEntities handles numeric slash and quotes used by HN', () => {
    assert.equal(decodeEntities('https:&#x2F;&#x2F;example.com&#x2F;jobs'), 'https://example.com/jobs');
    assert.equal(decodeEntities('I&#x27;m Adriaan'), "I'm Adriaan");
    assert.equal(decodeEntities('Growth Lead &amp; Systems'), 'Growth Lead & Systems');
});
t('htmlToPlainAndUrls unescapes hrefs and strips tags', () => {
    const { text, urls } = htmlToPlainAndUrls(hiringHtml);
    assert.ok(text.startsWith('Simple Analytics | DevOps Engineer'));
    assert.ok(text.includes("I'm Adriaan"));
    assert.ok(!text.includes('<p>'));
    assert.ok(!text.includes('&#x2F;'));
    assert.deepEqual(urls, ['https://www.simpleanalytics.com/jobs/devops']);
});
t('extractEmails keeps public addresses and drops junk', () => {
    assert.deepEqual(extractEmails('Write to careers@neo.co or martin@mydatavalue.com'), ['careers@neo.co', 'martin@mydatavalue.com']);
    assert.deepEqual(extractEmails('noreply@example.com and logo@2x.png'), []);
});
t('extractDomain and hnItemUrl', () => {
    assert.equal(extractDomain('https://www.simpleanalytics.com/jobs/devops'), 'simpleanalytics.com');
    assert.equal(extractDomain('not a url'), '');
    assert.equal(hnItemUrl('50338732'), 'https://news.ycombinator.com/item?id=50338732');
});
t('pickApplyUrl prefers job/career boards over incidental links', () => {
    const urls = ['https://arxiv.org/abs/2506.20380', 'https://synteq.com/career/growth-lead'];
    assert.equal(pickApplyUrl(urls), 'https://synteq.com/career/growth-lead');
    assert.equal(pickApplyUrl(['https://news.ycombinator.com/item?id=1', 'https://example.com']), 'https://example.com');
    assert.equal(pickApplyUrl([]), '');
});
t('remoteFlagFromText', () => {
    assert.deepEqual(remoteFlagFromText('REMOTE (US)'), { remote: true, workStyle: 'remote' });
    assert.deepEqual(remoteFlagFromText('ONSITE | London'), { remote: false, workStyle: 'onsite' });
    assert.deepEqual(remoteFlagFromText('Hybrid / remote OK'), { remote: true, workStyle: 'hybrid' });
    assert.deepEqual(remoteFlagFromText('No location given'), { remote: false, workStyle: 'unspecified' });
});

// ---- headline / job parse ----
t('parseHiringHeadline splits the classic pipe format', () => {
    const p = parseHiringHeadline('Simple Analytics | DevOps Engineer | REMOTE (worldwide) | Full-time');
    assert.equal(p.company, 'Simple Analytics');
    assert.equal(p.role, 'DevOps Engineer');
    assert.ok(p.rest.includes('REMOTE (worldwide)'));
});
t('parseHiringHeadline fallback for "X is hiring Y"', () => {
    const p = parseHiringHeadline('Acme Corp is hiring a Staff Engineer in NYC');
    assert.equal(p.company, 'Acme Corp');
    assert.equal(p.role, 'Staff Engineer in NYC');
});
t('parseJobComment structures a real encoded HN hiring comment', () => {
    const rec = parseJobComment({
        id: 50338732,
        author: 'AdriaanvRossum',
        created_at: '2026-11-02T16:01:43.000Z',
        text: hiringHtml,
        children: [{}, {}],
    }, {
        id: '50338728',
        title: 'Ask HN: Who is hiring? (November 2026)',
        hnUrl: 'https://news.ycombinator.com/item?id=50338728',
    });
    assert.equal(rec.type, 'who_is_hiring');
    assert.equal(rec.company, 'Simple Analytics');
    assert.equal(rec.role, 'DevOps Engineer');
    assert.equal(rec.remote, true);
    assert.equal(rec.workStyle, 'remote');
    assert.ok(rec.locations.some((l) => /worldwide/i.test(l)));
    assert.equal(rec.applyUrl, 'https://www.simpleanalytics.com/jobs/devops');
    assert.deepEqual(rec.contactEmails, ['careers@simpleanalytics.com']);
    assert.equal(rec.author, 'AdriaanvRossum');
    assert.equal(rec.hnUrl, 'https://news.ycombinator.com/item?id=50338732');
    assert.equal(rec.threadId, '50338728');
    assert.equal(rec.domain, 'simpleanalytics.com');
    assert.ok(!rec.text.includes('&#x2F;'));
});
t('parseJobComment skips deleted or empty comments', () => {
    assert.equal(parseJobComment({ id: 1, text: '' }), null);
    assert.equal(parseJobComment({ id: 2, text: '[deleted]' }), null);
    assert.equal(parseJobComment({ id: 3, text: '[dead]' }), null);
});
t('parseJobComment keeps an onsite job and does not invent emails', () => {
    const rec = parseJobComment({
        id: 9,
        author: 'cam',
        created_at: '2026-11-02T16:03:23.000Z',
        text: 'University of Cambridge | PhD in AI | ONSITE | UK home fee status only',
    });
    assert.equal(rec.remote, false);
    assert.equal(rec.workStyle, 'onsite');
    assert.deepEqual(rec.contactEmails, []);
    assert.ok(rec.locations.some((l) => /UK/i.test(l)));
});
t('parseJobComment skips top-level UPDATE notes that are not job posts', () => {
    assert.equal(parseJobComment({
        id: 99,
        text: "UPDATE (Nov 13): We're no longer taking applications for these roles. Thanks to everyone who applied.",
    }), null);
});
t('normalizeJobs maps a list and drops empties', () => {
    const out = normalizeJobs([
        { id: 1, text: hiringHtml },
        { id: 2, text: '[deleted]' },
    ], { id: 't' });
    assert.equal(out.length, 1);
    assert.equal(out[0].company, 'Simple Analytics');
});

t('parseHiringHeadline does not treat ONSITE as a role', () => {
    const p = parseHiringHeadline('Shepherd (Series B) | ONSITE | San Francisco, CA');
    assert.equal(p.company, 'Shepherd (Series B)');
    assert.equal(p.role, '');
    assert.ok(p.rest.includes('ONSITE'));
    assert.ok(p.rest.includes('San Francisco, CA'));
});
t('parseJobComment skips employment-type and requirement pipe parts as locations', () => {
    const rec = parseJobComment({
        id: 10,
        text: 'Simple Analytics | DevOps Engineer | REMOTE (worldwide, any timezone) | Full-time, 32h, 24h possible | €5,000/month (full-time) | https://www.simpleanalytics.com/jobs/devops',
    });
    assert.equal(rec.company, 'Simple Analytics');
    assert.equal(rec.role, 'DevOps Engineer');
    assert.equal(rec.remote, true);
    assert.ok(!rec.locations.some((l) => /full-time/i.test(l)));
    assert.ok(rec.locations.some((l) => /worldwide/i.test(l)));
});
t('pickApplyUrl skips paper/social URLs', () => {
    assert.equal(
        pickApplyUrl(['https://arxiv.org/abs/2506.20380', 'https://geotessera.org/']),
        'https://geotessera.org/',
    );
});
t('Shepherd-style job has empty role and SF location', () => {
    const rec = parseJobComment({
        id: 50338792,
        text: 'Shepherd (Series B) | ONSITE | San Francisco, CA<p>We are hiring engineers.',
    });
    assert.equal(rec.company, 'Shepherd (Series B)');
    assert.equal(rec.role, '');
    assert.equal(rec.remote, false);
    assert.deepEqual(rec.locations, ['San Francisco, CA']);
});

// ---- show hn ----
t('normalizeShowHn extracts domain, HN URL, and points', () => {
    const rec = normalizeShowHn({
        objectID: '50657424',
        author: 'k-adam',
        created_at: '2026-11-26T17:26:45Z',
        num_comments: 3,
        points: 12,
        title: 'Show HN: Real-time lights and shadows in CSS 3D',
        url: 'https://k-adam.github.io/CSS3D-Renderer/demos/lights-out/index.html',
        story_text: 'A CSS 3D demo. Contact me at hello@k-adam.dev if you want the source.',
    });
    assert.equal(rec.type, 'show_hn');
    assert.equal(rec.points, 12);
    assert.equal(rec.commentCount, 3);
    assert.equal(rec.domain, 'k-adam.github.io');
    assert.equal(rec.productUrl, 'https://k-adam.github.io/CSS3D-Renderer/demos/lights-out/index.html');
    assert.equal(rec.hnUrl, 'https://news.ycombinator.com/item?id=50657424');
    assert.deepEqual(rec.contactEmails, ['hello@k-adam.dev']);
    assert.equal(rec.createdAt, '2026-11-26T17:26:45Z');
});
t('normalizeShowMany drops missing ids and duplicates', () => {
    const hit = { objectID: '1', title: 'Show HN: X', url: 'https://example.com', points: 1 };
    const out = normalizeShowMany([hit, hit, { title: 'no id' }]);
    assert.equal(out.length, 1);
});

// ---- filters / merge ----
t('normalizeMode defaults to both', () => {
    assert.equal(normalizeMode('show_hn'), 'show_hn');
    assert.equal(normalizeMode('who_is_hiring'), 'who_is_hiring');
    assert.equal(normalizeMode(''), 'both');
    assert.equal(normalizeMode('nope'), 'both');
});
t('keyword and remoteOnly and minPoints filters', () => {
    const job = parseJobComment({ id: 1, text: hiringHtml });
    const launch = normalizeShowHn({ objectID: '2', title: 'Show HN: CSS 3D', url: 'https://example.com', points: 5 });
    assert.equal(matchesFilters(job, { keywords: ['devops'] }), true);
    assert.equal(matchesFilters(job, { keywords: ['cobol'] }), false);
    assert.equal(matchesFilters(job, { remoteOnly: true }), true);
    const onsite = parseJobComment({ id: 3, text: 'Acme | Cook | ONSITE | Paris' });
    assert.equal(matchesFilters(onsite, { remoteOnly: true }), false);
    assert.equal(matchesFilters(launch, { remoteOnly: true }), true, 'Show HN should not be dropped by remoteOnly');
    assert.equal(matchesFilters(launch, { minPoints: 6 }), false);
    assert.equal(matchesFilters(launch, { minPoints: 5 }), true);
    assert.equal(matchesFilters(job, { minPoints: 100 }), true, 'hiring comments ignore minPoints');
});
t('mergeAndCap both-mode splits so jobs are not crowded out by Show HN', () => {
    const jobs = Array.from({ length: 40 }, (_, i) => ({ type: 'who_is_hiring', id: `j${i}` }));
    const launches = Array.from({ length: 40 }, (_, i) => ({ type: 'show_hn', id: `s${i}` }));
    const merged = mergeAndCap({ jobs, launches, mode: 'both', maxResults: 50 });
    assert.equal(merged.items.length, 50);
    const jobCount = merged.items.filter((x) => x.type === 'who_is_hiring').length;
    const showCount = merged.items.filter((x) => x.type === 'show_hn').length;
    assert.equal(jobCount, 25);
    assert.equal(showCount, 25);
    assert.equal(merged.truncated, true);
});
t('mergeAndCap fills from the other side when one feed is short', () => {
    const jobs = [{ type: 'who_is_hiring', id: 'j1' }];
    const launches = Array.from({ length: 40 }, (_, i) => ({ type: 'show_hn', id: `s${i}` }));
    const merged = mergeAndCap({ jobs, launches, mode: 'both', maxResults: 10 });
    assert.equal(merged.items.length, 10);
    assert.equal(merged.items.filter((x) => x.type === 'who_is_hiring').length, 1);
});
t('applyLeadFilters default maxResults is 50', () => {
    const jobs = Array.from({ length: 80 }, (_, i) => ({ type: 'who_is_hiring', id: `j${i}`, remote: true, title: 'x' }));
    const out = applyLeadFilters({ jobs, launches: [], mode: 'who_is_hiring' });
    assert.equal(out.items.length, 50);
    assert.equal(out.truncated, true);
});

// ---- URL builders / thread picker ----
t('buildShowHnUrl and buildHiringThreadsUrl use official endpoints', () => {
    const show = new URL(buildShowHnUrl({ hitsPerPage: 50, minPoints: 10 }));
    assert.equal(`${show.origin}${show.pathname}`, `${HN_SEARCH_URL}`);
    assert.equal(show.searchParams.get('tags'), 'show_hn');
    assert.equal(show.searchParams.get('numericFilters'), 'points>=10');
    const hire = new URL(buildHiringThreadsUrl());
    assert.equal(hire.searchParams.get('tags'), 'story,author_whoishiring');
    assert.equal(itemUrl(50338728), `${HN_ITEM_URL}/50338728`);
});
t('isHiringThreadTitle and pickLatestHiringThread ignore Who wants to be hired', () => {
    assert.equal(isHiringThreadTitle('Ask HN: Who is hiring? (November 2026)'), true);
    assert.equal(isHiringThreadTitle('Ask HN: Who wants to be hired? (November 2026)'), false);
    const picked = pickLatestHiringThread([
        { objectID: '1', title: 'Ask HN: Who wants to be hired? (November 2026)' },
        { objectID: '50338728', title: 'Ask HN: Who is hiring? (November 2026)' },
    ]);
    assert.equal(picked.objectID, '50338728');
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
                res.end('{}');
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
            setTimeout(() => {
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end('{"late":true}');
            }, 4000);
        });
        const t0 = Date.now();
        try {
            let threw = null;
            try { await getJson(url, { retries: 0, timeoutMs: 200 }); } catch (err) { threw = err; }
            assert.ok(threw, 'expected timeout');
            assert.ok(Date.now() - t0 < 2000, `timeout took too long: ${Date.now() - t0}ms`);
        } finally {
            server.close();
        }
    });

    await t('getJson honors an outer AbortController so nothing can hang', async () => {
        const { server, url } = await listen((_req, res) => {
            setTimeout(() => {
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end('{"late":true}');
            }, 4000);
        });
        const t0 = Date.now();
        try {
            let threw = null;
            try { await getJson(url, { retries: 0, timeoutMs: 5000, signal: AbortSignal.timeout(200) }); } catch (err) { threw = err; }
            assert.ok(threw, 'expected outer abort');
            assert.ok(Date.now() - t0 < 2000, `outer abort took too long: ${Date.now() - t0}ms`);
        } finally {
            server.close();
        }
    });

    await t('getJson fatal 404 does not retry forever', async () => {
        let hits = 0;
        const { server, url } = await listen((_req, res) => {
            hits++;
            res.writeHead(404, { 'content-type': 'application/json' });
            res.end('{}');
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
