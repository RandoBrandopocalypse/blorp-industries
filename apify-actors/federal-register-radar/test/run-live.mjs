#!/usr/bin/env node
// Live smoke test against the official Federal Register API with default input {}.
import { writeFileSync, mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { fetchFederalRegister, startDateFromDaysBack } from '../src/sources.js';
import { normalizeMany } from '../src/normalize.js';
import { applyFilters } from '../src/filter.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'test-results');
mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const startDate = startDateFromDaysBack(7);
const result = await fetchFederalRegister({
    startDate,
    maxRecords: 50,
    requestTimeoutMs: 12000,
    sourceTimeoutMs: 14000,
});
const normalized = normalizeMany(result.documents);
const applied = applyFilters(normalized, {}, { maxResults: 50 });
const pipelineMs = Date.now() - t0;

const required = ['documentNumber', 'title', 'type', 'publicationDate', 'htmlUrl', 'source'];
const bad = applied.documents.filter((d) => required.some((k) => !d[k]));

writeFileSync(resolve(outDir, 'smoke-summary.json'), JSON.stringify({
    finishedAt: new Date().toISOString(),
    input: {},
    startDate,
    fetched: result.fetched,
    pages: result.pages,
    totalCount: result.totalCount,
    fetchMs: result.ms,
    pipelineMs,
    timedOut: result.timedOut,
    error: result.error,
    afterNormalize: normalized.length,
    output: applied.documents.length,
    types: [...new Set(applied.documents.map((d) => d.type))],
}, null, 2));
writeFileSync(resolve(root, 'example-dataset.json'), JSON.stringify(applied.documents, null, 2));
writeFileSync(resolve(outDir, 'example-dataset.json'), JSON.stringify(applied.documents, null, 2));

console.log(JSON.stringify({
    pipelineOk: applied.documents.length > 0 && pipelineMs < 15000 && !result.timedOut && !result.error,
    records: applied.documents.length,
    fetched: result.fetched,
    startDate,
    pipelineMs,
    first: applied.documents[0] ? {
        documentNumber: applied.documents[0].documentNumber,
        type: applied.documents[0].type,
        title: applied.documents[0].title,
        publicationDate: applied.documents[0].publicationDate,
    } : null,
}, null, 2));

if (!applied.documents.length) { console.error('FAIL: default input produced an empty dataset'); process.exit(1); }
if (pipelineMs >= 15000) { console.error(`FAIL: pipeline ${pipelineMs}ms exceeded 15s`); process.exit(1); }
if (result.timedOut || result.error) { console.error(`FAIL: ${result.error || 'timed out'}`); process.exit(1); }
if (bad.length) { console.error('FAIL: records missing required fields'); process.exit(1); }

const storage = resolve(root, 'storage');
mkdirSync(resolve(storage, 'key_value_stores/default'), { recursive: true });
writeFileSync(resolve(storage, 'key_value_stores/default/INPUT.json'), '{}');
const actorT0 = Date.now();
const child = spawn(process.execPath, ['src/main.js'], {
    cwd: root,
    env: { ...process.env, APIFY_LOCAL_STORAGE_DIR: storage, APIFY_HEADLESS: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
});
child.stdout.on('data', (d) => process.stdout.write(d));
let stderr = '';
child.stderr.on('data', (d) => { stderr += d; process.stderr.write(d); });
const exitCode = await new Promise((resolve) => child.on('close', resolve));
const actorMs = Date.now() - actorT0;
if (exitCode !== 0) { console.error(`FAIL: Actor exit ${exitCode} in ${actorMs}ms\n${stderr}`); process.exit(1); }
if (actorMs >= 15000) { console.error(`FAIL: Actor default-input run ${actorMs}ms exceeded 15s`); process.exit(1); }
const datasetDir = resolve(storage, 'datasets/default');
const datasetFiles = existsSync(datasetDir)
    ? readdirSync(datasetDir).filter((f) => f.endsWith('.json') && f !== '__metadata__.json')
    : [];
if (datasetFiles.length === 0) { console.error('FAIL: Actor default input wrote no dataset records'); process.exit(1); }
const outputPath = resolve(storage, 'key_value_stores/default/OUTPUT.json');
const output = existsSync(outputPath) ? JSON.parse(readFileSync(outputPath, 'utf8')) : null;
writeFileSync(resolve(outDir, 'actor-smoke.json'), JSON.stringify({ exitCode, actorMs, datasetRecords: datasetFiles.length, output }, null, 2));
console.log(`PASS live smoke: pipeline ${applied.documents.length} records in ${pipelineMs}ms; Actor ${datasetFiles.length} records in ${actorMs}ms`);
