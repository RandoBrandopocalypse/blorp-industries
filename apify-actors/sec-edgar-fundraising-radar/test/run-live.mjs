#!/usr/bin/env node
// Live smoke test against official SEC EDGAR Atom feeds with default input {}.
import { writeFileSync, mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { fetchSecFilings } from '../src/sources.js';
import { normalizeMany } from '../src/normalize.js';
import { applyFilters } from '../src/filter.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'test-results');
mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const result = await fetchSecFilings({
    mode: 'both',
    count: 100,
    requestTimeoutMs: 12000,
    sourceTimeoutMs: 14000,
});
const formD = normalizeMany(result.formD, { modeHint: 'form_d' });
const form8k = normalizeMany(result.form8k, { modeHint: '8k' });
const applied = applyFilters({ formD, form8k, keyword: '', mode: 'both', maxResults: 50 });
const pipelineMs = Date.now() - t0;

const required = ['type', 'companyName', 'cik', 'formType', 'accessionNumber', 'filingUrl', 'source'];
const bad = applied.items.filter((d) => required.some((k) => !d[k]));
const dCount = applied.items.filter((i) => i.type === 'form_d').length;
const kCount = applied.items.filter((i) => i.type === '8k').length;

writeFileSync(resolve(outDir, 'smoke-summary.json'), JSON.stringify({
    finishedAt: new Date().toISOString(),
    input: {},
    fetchMs: result.ms,
    pipelineMs,
    timedOut: result.timedOut,
    error: result.error,
    rawFormD: result.formD.length,
    raw8k: result.form8k.length,
    formDNormalized: formD.length,
    form8kNormalized: form8k.length,
    output: applied.items.length,
    dCount,
    kCount,
}, null, 2));
writeFileSync(resolve(root, 'example-dataset.json'), JSON.stringify(applied.items, null, 2));
writeFileSync(resolve(outDir, 'example-dataset.json'), JSON.stringify(applied.items, null, 2));

console.log(JSON.stringify({
    pipelineOk: applied.items.length > 0 && pipelineMs < 15000 && !result.timedOut,
    records: applied.items.length,
    dCount,
    kCount,
    pipelineMs,
    first: applied.items[0] ? { type: applied.items[0].type, companyName: applied.items[0].companyName, formType: applied.items[0].formType } : null,
}, null, 2));

if (!applied.items.length) { console.error('FAIL: default input produced an empty dataset'); process.exit(1); }
if (pipelineMs >= 15000) { console.error(`FAIL: pipeline ${pipelineMs}ms exceeded 15s`); process.exit(1); }
if (bad.length) { console.error('FAIL: records missing required fields'); process.exit(1); }
if (dCount < 1 || kCount < 1) {
    console.error(`FAIL: default both-mode mix missing a type (form_d=${dCount}, 8k=${kCount})`);
    process.exit(1);
}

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
console.log(`PASS live smoke: pipeline ${applied.items.length} records in ${pipelineMs}ms (${dCount} Form D, ${kCount} 8-K); Actor ${datasetFiles.length} records in ${actorMs}ms`);
