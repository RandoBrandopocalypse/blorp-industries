#!/usr/bin/env node
// Live smoke test against official openFDA enforcement APIs with empty/default input {}.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyDefaults, fetchRecalls } from '../src/main.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'test-results');
mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const input = applyDefaults({});
const result = await fetchRecalls(input);
const ms = Date.now() - t0;
const sample = result.records || [];
const required = [
    'recallNumber', 'category', 'classification', 'status', 'recallingFirm',
    'productDescription', 'reasonForRecall', 'distributionPattern',
    'city', 'state', 'reportDate', 'recallInitiationDate',
];

const missing = sample.filter((r) => required.some((k) => typeof r[k] === 'undefined'));
const summary = {
    finishedAt: new Date().toISOString(),
    input,
    fetched: result.fetched,
    pages: result.pages,
    hitCount: result.hitCount,
    perCategory: result.perCategory,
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

const cats = new Set(sample.map((r) => r.category));
const report = {
    ok: sample.length > 0 && ms < 15000 && !result.timedOut && !result.error && missing.length === 0,
    records: sample.length,
    hitCount: result.hitCount,
    pages: result.pages,
    categories: [...cats],
    ms,
    timedOut: result.timedOut,
    error: result.error || null,
    first: sample[0]
        ? {
            recallNumber: sample[0].recallNumber,
            category: sample[0].category,
            classification: sample[0].classification,
            status: sample[0].status,
            recallingFirm: sample[0].recallingFirm,
            reportDate: sample[0].reportDate,
        }
        : null,
};
console.log(JSON.stringify(report, null, 2));

if (!sample.length) { console.error('FAIL: no live records returned for default input {}'); process.exit(1); }
if (ms >= 15000) { console.error(`FAIL: runtime ${ms}ms exceeded 15s`); process.exit(1); }
if (result.timedOut) { console.error('FAIL: source timed out'); process.exit(1); }
if (result.error) { console.error(`FAIL: ${result.error}`); process.exit(1); }
if (missing.length) { console.error('FAIL: sample records missing required fields'); process.exit(1); }
const badDate = sample.filter((r) => r.reportDate && !/^\d{4}-\d{2}-\d{2}$/.test(r.reportDate));
if (badDate.length) { console.error('FAIL: reportDate is not YYYY-MM-DD'); process.exit(1); }
if (sample.length !== 50) { console.error(`FAIL: default maxResults should return 50 records, got ${sample.length}`); process.exit(1); }
console.log(`PASS live smoke: ${sample.length} records in ${ms}ms with default input {}`);
