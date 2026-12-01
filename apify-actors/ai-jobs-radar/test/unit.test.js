import assert from 'node:assert/strict';
import { matchesFilters, diffNew, updateSeen, dedupe, canonicalUrl } from '../src/filter.js';
import { parseCompany, htmlToText } from '../src/sources.js';
import { classifyRoles, isRemoteUS, parseSalary, enrich, isExcludedBoard, isExcludedJob, ROLE_CATEGORIES } from '../src/classify.js';
import { DEFAULT_COMPANIES } from '../src/companies.js';

const raw = (o = {}) => ({ jobKey: 'greenhouse:x:1', company: 'Acme AI', boardSlug: 'acme', title: 'Senior ML Engineer', department: 'Research', team: '', location: 'Austin, TX', allLocations: ['Austin, TX'], isRemote: false, employmentType: 'FullTime', compensation: '', url: 'https://x/1', publishedAt: new Date().toISOString(), description: 'Work on Grok', ...o });
const job = (o) => enrich(raw(o));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

// ---- v1 behaviour kept ----
t('keyword any-match', () => assert.equal(matchesFilters(job(), { keywords: ['engineer'] }), true));
t('short keyword whole-word', () => { assert.equal(matchesFilters(job({ title: 'Email Marketer' }), { keywords: ['ml'] }), false); assert.equal(matchesFilters(job(), { keywords: ['ml'] }), true); });
t('exclude keyword', () => assert.equal(matchesFilters(job(), { excludeKeywords: ['senior'] }), false));
t('locationContains match/miss', () => { assert.equal(matchesFilters(job(), { locationContains: ['austin'] }), true); assert.equal(matchesFilters(job(), { locationContains: ['london'] }), false); });
t('locationContains short code TX whole word', () => { assert.equal(matchesFilters(job(), { locationContains: ['TX'] }), true); assert.equal(matchesFilters(job({ location: 'Textile City', allLocations: ['Textile City'] }), { locationContains: ['TX'] }), false); });
t('description search on/off', () => { assert.equal(matchesFilters(job(), { keywords: ['grok'] }), false); assert.equal(matchesFilters(job(), { keywords: ['grok'], searchDescription: true }), true); });
t('postedWithinDays', () => { assert.equal(matchesFilters(job({ publishedAt: '2020-01-01T00:00:00Z' }), { postedWithinDays: 7 }), false); assert.equal(matchesFilters(job(), { postedWithinDays: 7 }), true); assert.equal(matchesFilters(job({ publishedAt: null }), { postedWithinDays: 7 }), false); });
t('diffNew', () => assert.deepEqual(diffNew([job(), job({ jobKey: 'b' })], { 'greenhouse:x:1': {} }).map((j) => j.jobKey), ['b']));
t('updateSeen keeps failed boards, prunes old', () => {
    const now = '2026-11-23T00:00:00.000Z';
    const seen = { 'lever:p:1': { firstSeen: '2026-01-01T00:00:00Z', lastSeen: '2026-01-01T00:00:00Z' }, 'ashby:o:1': { firstSeen: '2026-01-01T00:00:00Z', lastSeen: '2026-01-01T00:00:00Z' } };
    const next = updateSeen(seen, [job()], ['lever:p:'], now);
    assert.ok(next['lever:p:1']); assert.ok(!next['ashby:o:1']); assert.equal(next['greenhouse:x:1'].firstSeen, now);
});
t('parseCompany', () => { assert.deepEqual(parseCompany('greenhouse:xai|xAI'), { ats: 'greenhouse', slug: 'xai', name: 'xAI', raw: 'greenhouse:xai|xAI' }); assert.equal(parseCompany('notion').ats, null); assert.ok(parseCompany('bad slug/../x').error); });
t('htmlToText', () => assert.equal(htmlToText('&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;'), 'Hi & bye'));

// ---- (d) optional excludeCompanies list ----
t('excludeCompanies skips matching boards; empty list skips nothing', () => { assert.equal(isExcludedBoard('acme-robotics', 'Acme Robotics', ['acme']), true); assert.equal(isExcludedBoard('xai', 'xAI', ['acme']), false); assert.equal(isExcludedBoard('acme', 'Acme', []), false); });
t('excludeCompanies drops matching jobs only when set', () => { assert.equal(isExcludedJob(raw({ company: 'Acme' }), ['ACME']), true); assert.equal(matchesFilters(job({ company: 'Acme', boardSlug: 'acme' }), { excludeCompanies: ['acme'] }), false); assert.equal(matchesFilters(job({ company: 'Acme', boardSlug: 'acme' }), {}), true); assert.equal(matchesFilters(job(), {}), true); });
t('registry: >=300 boards, xAI first', () => {
    assert.ok(DEFAULT_COMPANIES.length >= 300, `only ${DEFAULT_COMPANIES.length}`);
    assert.match(DEFAULT_COMPANIES[0], /^greenhouse:xai\|/);
    assert.equal(new Set(DEFAULT_COMPANIES.map((c) => c.split('|')[0])).size, DEFAULT_COMPANIES.length, 'duplicate board');
});

// ---- (c) salary parser ----
const S = (c, d, min, max, per) => { const r = parseSalary(c, d); assert.equal(r.salaryMinUsd, min, `${c}|${d}`); assert.equal(r.salaryMaxUsd, max, `${c}|${d}`); if (per) assert.equal(r.salaryPeriod, per); };
t('salary: Ashby summary $164.5K – $200K', () => S('$164.5K – $200K', '', 164500, 200000, 'year'));
t('salary: comma range in description', () => S('', 'About us...\nThe base salary range for this role is $108,000 - $162,000 USD per year.', 108000, 162000, 'year'));
t('salary: hourly annualized', () => S('', 'Pay rate: $32 - $95 per hour', 66560, 197600, 'hour'));
t('salary: Lever structured USD 150000-200000 per-year-salary', () => S('USD 150000-200000 per-year-salary', '', 150000, 200000, 'year'));
t('salary: single hourly figure', () => S('', 'Compensation: $45/hour', 93600, 93600, 'hour'));
t('salary: ignores funding amounts', () => S('', 'We raised $100M to $200M from investors.', null, null));
t('salary: ignores $ without pay words', () => S('', 'Customers save $50 - $100 every month.', null, null));
t('salary: none', () => S('', 'Competitive pay.', null, null));
t('salary: trailing "per year" beats "monthly" elsewhere on the line (regression: Oscar Health x12)', () => S('', 'Pay range (monthly bonus eligible): $85,199 - $111,823 per year', 85199, 111823, 'year'));
t('salary: big range without period stays annual even if "month" appears in the line', () => S('', 'Salary: $150,000–$165,000, plus equity and benefits (paid monthly)', 150000, 165000, 'year'));
t('salary: bare "$200 - $240" (no K, no period) read as $200K-$240K/yr', () => S('$200 - $240', '', 200000, 240000, 'year'));
t('salary: "$65 – $158 per hour" stays hourly', () => S('$65 – $158 per hour', '', 135200, 328640, 'hour'));
t('minSalaryUsd filter', () => {
    assert.equal(matchesFilters(job({ compensation: '$164.5K – $200K' }), { minSalaryUsd: 150000 }), true);
    assert.equal(matchesFilters(job({ compensation: '$90K – $120K' }), { minSalaryUsd: 150000 }), false);
    assert.equal(matchesFilters(job(), { minSalaryUsd: 150000 }), false);
    assert.equal(matchesFilters(job(), { minSalaryUsd: 150000, includeJobsWithoutSalary: true }), true);
});

// ---- remote-US ----
const R = (loc, exp, isRemote = /remote/i.test(loc)) => assert.equal(isRemoteUS({ isRemote, location: loc, allLocations: [loc] }), exp, loc);
t('remoteUS true cases', () => { for (const l of ['Remote - US', 'Remote, United States', 'Remote (USA)', 'Remote', 'Remote, International', 'San Francisco, CA; Remote', 'Remote - Texas', 'Remote, North America']) R(l, true); });
t('remoteUS false cases', () => { for (const l of ['Remote - CAN', 'Remote - UK', 'Remote, Canada', 'Remote in India', 'Remote (EMEA)', 'Remote - London, UK', 'Remote - Toronto, ON, CA']) R(l, false); R('Austin, TX', false); });
t('remoteUS + locationContains = either', () => {
    const f = { remoteUS: true, locationContains: ['austin', 'texas', 'tx'] };
    assert.equal(matchesFilters(job(), f), true); // Austin onsite
    assert.equal(matchesFilters(job({ location: 'Remote - US', allLocations: ['Remote - US'], isRemote: true }), f), true);
    assert.equal(matchesFilters(job({ location: 'New York, NY', allLocations: ['New York, NY'] }), f), false);
    assert.equal(matchesFilters(job({ location: 'Remote, Canada', allLocations: ['Remote, Canada'], isRemote: true }), f), false);
});

// ---- (b) role-category accuracy on a hand-labeled set ----
const GOLD = [
    ['Machine Learning Engineer, Inference', ['AI/ML', 'Engineering']],
    ['Research Scientist, Pretraining', ['AI/ML']],
    ['Member of Technical Staff', ['AI/ML']],
    ['AI Tutor, Applied Math - Temporary', ['AI/ML', 'Data/Training Ops']],
    ['AI Red Teamer', ['AI/ML', 'Safety/Eval']],
    ['Trust & Safety Analyst', ['Safety/Eval']],
    ['Model Evaluation Lead', ['Safety/Eval']],
    ['Prompt Engineer', ['Agent/Prompt Ops', 'Engineering']],
    ['AI Agent Operations Specialist', ['AI/ML', 'Agent/Prompt Ops', 'Operations']],
    ['Forward Deployed Engineer', ['Deployment/Solutions', 'Engineering']],
    ['Solutions Architect', ['Deployment/Solutions', 'Engineering']],
    ['AI Deployment Manager', ['AI/ML', 'Deployment/Solutions']],
    ['Manager, Human Data Operations', ['Data/Training Ops', 'Operations']],
    ['Data Annotation Specialist', ['Data/Training Ops']],
    ['Senior Software Engineer, Backend', ['Engineering']],
    ['Site Reliability Engineer', ['Engineering']],
    ['Supplier Quality Specialist', ['Operations']],
    ['Production Supervisor', ['Operations']],
    ['Supply Chain Program Manager', ['Operations']],
    ['Account Executive, Mid-Market', []],
    ['Recruiter', []],
    ['Safety Trainer, X Money', ['Safety/Eval']],
    ['Technical Program Manager, Training Infrastructure', ['Engineering', 'Operations']],
    ['Customer Success Engineer', ['Deployment/Solutions', 'Engineering']],
    ['Applied AI Engineer', ['AI/ML', 'Engineering']],
];
t('role categories: exact-match accuracy >= 85% and every label valid', () => {
    let exact = 0; const misses = [];
    for (const [title, exp] of GOLD) {
        const got = classifyRoles({ title, department: '', team: '' });
        assert.ok(got.every((c) => ROLE_CATEGORIES.includes(c)));
        if (JSON.stringify([...got].sort()) === JSON.stringify([...exp].sort())) exact++; else misses.push(`${title}: got ${got.join('+') || '-'} want ${exp.join('+') || '-'}`);
    }
    const acc = exact / GOLD.length;
    console.log(`   role accuracy ${exact}/${GOLD.length} = ${(acc * 100).toFixed(0)}%`); misses.forEach((m) => console.log('   miss:', m));
    assert.ok(acc >= 0.85);
});
t('roleCategories filter', () => { assert.equal(matchesFilters(job({ title: 'AI Red Teamer' }), { roleCategories: ['Safety/Eval'] }), true); assert.equal(matchesFilters(job({ title: 'Recruiter' }), { roleCategories: ['Safety/Eval', 'AI/ML'] }), false); });

// ---- dedup ----
t('dedupe: same jobKey, same URL, same company+title+location; stable order', () => {
    const a = raw({ jobKey: 'g:a:1', url: 'https://j/1?src=x', publishedAt: '2026-11-20T00:00:00Z' });
    const b = raw({ jobKey: 'g:a:1', url: 'https://j/1', publishedAt: '2026-11-20T00:00:00Z' });
    const c = raw({ jobKey: 'g:a:2', url: 'https://j/1/', publishedAt: '2026-11-19T00:00:00Z' });
    const d = raw({ jobKey: 'g:a:3', url: 'https://j/3', title: 'Senior ML  Engineer', publishedAt: '2026-11-18T00:00:00Z' });
    const e = raw({ jobKey: 'g:a:4', url: 'https://j/4', title: 'Other', publishedAt: '2026-11-25T00:00:00Z' });
    const out1 = dedupe([a, b, c, d, e]).map((j) => j.jobKey); const out2 = dedupe([e, d, c, b, a]).map((j) => j.jobKey);
    assert.deepEqual(out1, ['g:a:4', 'g:a:1']); assert.deepEqual(out1, out2);
});
t('canonicalUrl keeps job-id query params (regression: Databricks ?gh_jid collapsed 878 jobs to 1)', () => {
    assert.notEqual(canonicalUrl('https://databricks.com/careers/job?gh_jid=1'), canonicalUrl('https://databricks.com/careers/job?gh_jid=2'));
    assert.equal(canonicalUrl('https://j.co/x/1/?utm_source=a#top'), canonicalUrl('https://j.co/x/1'));
    const jobs = [1, 2, 3].map((i) => raw({ jobKey: `g:d:${i}`, title: `Role ${i}`, url: `https://databricks.com/careers/job?gh_jid=${i}` }));
    assert.equal(dedupe(jobs).length, 3);
});
console.log(`${n} tests passed`);
