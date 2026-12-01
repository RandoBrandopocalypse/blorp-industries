#!/usr/bin/env node
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyDefaults, fetchPapers } from '../src/main.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'test-results');
mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const input = applyDefaults({});
const result = await fetchPapers(input);
const ms = Date.now() - t0;
const sample = result.records || [];
const required = ['arxivId', 'title', 'authors', 'primaryCategory', 'categories', 'published', 'updated', 'summary', 'pdfUrl', 'absUrl'];
const missing = sample.filter((r) => required.some((k) => typeof r[k] === 'undefined'));

const summary = { finishedAt: new Date().toISOString(), input, fetched: result.fetched, pages: result.pages, totalResults: result.totalResults, fetchMs: result.ms, totalMs: ms, timedOut: result.timedOut, truncated: result.truncated, error: result.error, first: sample[0] || null };
writeFileSync(resolve(outDir, 'smoke-summary.json'), JSON.stringify(summary, null, 2));
writeFileSync(resolve(root, 'example-dataset.json'), JSON.stringify(sample, null, 2));
writeFileSync(resolve(outDir, 'example-dataset.json'), JSON.stringify(sample, null, 2));

const report = { ok: sample.length > 0 && ms < 15000 && !result.timedOut && !result.error && missing.length === 0, records: sample.length, totalResults: result.totalResults, pages: result.pages, ms, timedOut: result.timedOut, error: result.error || null, first: sample[0] ? { arxivId: sample[0].arxivId, title: sample[0].title, primaryCategory: sample[0].primaryCategory, authors: sample[0].authors.slice(0, 3), pdfUrl: sample[0].pdfUrl, absUrl: sample[0].absUrl } : null };
console.log(JSON.stringify(report, null, 2));

if (!sample.length) { console.error('FAIL: no live records'); process.exit(1); }
if (ms >= 15000) { console.error(`FAIL: runtime ${ms}ms exceeded 15s`); process.exit(1); }
if (result.timedOut || result.error) { console.error('FAIL:', result.error); process.exit(1); }
if (missing.length) { console.error('FAIL: missing required fields'); process.exit(1); }
if (sample.length !== 50) { console.error(`FAIL: expected 50 records, got ${sample.length}`); process.exit(1); }
if (sample.some((r) => !r.title || !r.authors.length || !/^https:\/\/arxiv\.org\/pdf\//.test(r.pdfUrl) || !/^https:\/\/arxiv\.org\/abs\//.test(r.absUrl))) {
    console.error('FAIL: missing title/authors or bad URLs');
    process.exit(1);
}
console.log(`PASS live smoke: ${sample.length} records in ${ms}ms with default input {}`);
