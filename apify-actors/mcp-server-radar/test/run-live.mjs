#!/usr/bin/env node
// Live smoke test against the official MCP Registry. No Apify account, no keys, no spend.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchOfficialRegistry } from '../src/sources.js';
import { normalizeMany } from '../src/normalize.js';
import { matchesFilters, dedupe } from '../src/filter.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'test-results');
mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const input = {
    search: 'github',
    version: 'latest',
    requestTimeoutMs: 15000,
    sourceTimeoutMs: 45000,
    maxPages: 5,
    maxRecords: 40,
};

const result = await fetchOfficialRegistry(input);
const nowIso = new Date().toISOString();
const normalized = normalizeMany(result.servers, { nowIso });
const matched = dedupe(normalized.filter((s) => matchesFilters(s, { includeDeprecated: false })));
const sample = matched.slice(0, 25);
const ms = Date.now() - t0;

const summary = {
    finishedAt: nowIso,
    input,
    fetched: result.fetched,
    pages: result.pages,
    fetchMs: result.ms,
    totalMs: ms,
    timedOut: result.timedOut,
    truncated: result.truncated,
    error: result.error,
    afterNormalize: normalized.length,
    matched: matched.length,
    sample: sample.length,
    names: sample.map((s) => s.name),
};

writeFileSync(resolve(outDir, 'smoke-summary.json'), JSON.stringify(summary, null, 2));
writeFileSync(resolve(root, 'example-dataset.json'), JSON.stringify(sample, null, 2));
writeFileSync(resolve(outDir, 'example-dataset.json'), JSON.stringify(sample, null, 2));

console.log(JSON.stringify({
    ok: sample.length > 0 && ms < 60000 && !result.timedOut && !result.error,
    records: sample.length,
    fetched: result.fetched,
    pages: result.pages,
    ms,
    timedOut: result.timedOut,
    error: result.error || null,
    first: sample[0] ? { name: sample[0].name, title: sample[0].title, transports: sample[0].transports } : null,
}, null, 2));

if (!sample.length) {
    console.error('FAIL: no live records returned');
    process.exit(1);
}
if (ms >= 60000) {
    console.error(`FAIL: runtime ${ms}ms exceeded 60s`);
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
// Sanity: official field presence
const bad = sample.filter((s) => !s.name || !s.serverKey || !s.registryUrl);
if (bad.length) {
    console.error('FAIL: sample records missing required fields');
    process.exit(1);
}
console.log(`PASS live smoke: ${sample.length} records in ${ms}ms`);
