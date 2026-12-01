#!/usr/bin/env node
// Live smoke test against the official Grants.gov Search API with empty/default input {}.
// No Apify account, no keys, no spend.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyDefaults, fetchOpportunities } from '../src/main.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'test-results');
mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const input = applyDefaults({});
const result = await fetchOpportunities(input);
const ms = Date.now() - t0;
const sample = result.records || [];
const required = ['opportunityNumber', 'title', 'agency', 'status', 'openDate', 'closeDate', 'fundingCategory', 'opportunityUrl'];

const missing = sample.filter((r) => required.some((k) => typeof r[k] === 'undefined'));
const summary = {
    finishedAt: new Date().toISOString(),
    input,
    fetched: result.fetched,
    pages: result.pages,
    hitCount: result.hitCount,
    fetchMs: result.ms,
    totalMs: ms,
    timedOut: result.timedOut,
    truncated: result.truncated,
    error: result.error,
    sample: sample.length,
    first: sample[0] || null,
};

writeFileSync(resolve(outDir, 'smoke-summary.json'), JSON.stringify(summary, null, 2));
writeFileSync(resolve(root, 'example-dataset.json'), JSON.stringify(sample, null, 2));
writeFileSync(resolve(outDir, 'example-dataset.json'), JSON.stringify(sample, null, 2));

const report = {
    ok: sample.length > 0 && ms < 15000 && !result.timedOut && !result.error && missing.length === 0,
    records: sample.length,
    hitCount: result.hitCount,
    pages: result.pages,
    ms,
    timedOut: result.timedOut,
    error: result.error || null,
    first: sample[0]
        ? {
            opportunityNumber: sample[0].opportunityNumber,
            title: sample[0].title,
            agency: sample[0].agency,
            status: sample[0].status,
            openDate: sample[0].openDate,
            closeDate: sample[0].closeDate,
            fundingCategory: sample[0].fundingCategory,
            opportunityUrl: sample[0].opportunityUrl,
        }
        : null,
};
console.log(JSON.stringify(report, null, 2));

if (!sample.length) {
    console.error('FAIL: no live records returned for default input {}');
    process.exit(1);
}
if (ms >= 15000) {
    console.error(`FAIL: runtime ${ms}ms exceeded 15s`);
    process.exit(1);
}
if (result.timedOut) {
    console.error('FAIL: source timed out');
    process.exit(1);
}
if (result.error) {
    console.error(`FAIL: ${result.error}`);
    process.exit(1);
}
if (missing.length) {
    console.error('FAIL: sample records missing required fields');
    process.exit(1);
}
const badUrl = sample.filter((r) => !/^https:\/\/www\.grants\.gov\/search-results-detail\//.test(r.opportunityUrl));
if (badUrl.length) {
    console.error('FAIL: opportunityUrl is not a direct Grants.gov URL');
    process.exit(1);
}
console.log(`PASS live smoke: ${sample.length} records in ${ms}ms with default input {}`);
