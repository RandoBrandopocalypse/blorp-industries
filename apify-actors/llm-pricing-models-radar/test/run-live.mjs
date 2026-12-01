#!/usr/bin/env node
// Live smoke test against the official OpenRouter models API with default input {}.
// No Apify account, no keys, no spend. Also runs the real Actor entrypoint.
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { fetchOpenRouterModels } from '../src/sources.js';
import { normalizeMany } from '../src/normalize.js';
import { applyFilters } from '../src/filter.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'test-results');
mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const input = {}; // default input must succeed quickly and return a rich dataset
const result = await fetchOpenRouterModels({
    requestTimeoutMs: 12000,
    sourceTimeoutMs: 14000,
});
const normalized = normalizeMany(result.models);
const applied = applyFilters(normalized, {
    provider: '',
    keyword: '',
    minContextLength: 0,
    maxContextLength: 0,
    modality: '',
    freeOnly: false,
}, { sortBy: 'newest', maxResults: 100 });
const pipelineMs = Date.now() - t0;

const required = ['id', 'name', 'provider', 'openrouterUrl', 'source'];
const bad = applied.models.filter((m) => required.some((k) => !m[k]));
const priced = applied.models.filter((m) => m.inputPricePer1M != null || m.isFree);

writeFileSync(resolve(outDir, 'smoke-summary.json'), JSON.stringify({
    finishedAt: new Date().toISOString(),
    input,
    fetched: result.fetched,
    pages: result.pages,
    fetchMs: result.ms,
    pipelineMs,
    timedOut: result.timedOut,
    error: result.error,
    afterNormalize: normalized.length,
    matched: applied.matched,
    output: applied.models.length,
    providers: [...new Set(applied.models.map((m) => m.provider))].slice(0, 20),
}, null, 2));
writeFileSync(resolve(root, 'example-dataset.json'), JSON.stringify(applied.models, null, 2));
writeFileSync(resolve(outDir, 'example-dataset.json'), JSON.stringify(applied.models, null, 2));

console.log(JSON.stringify({
    pipelineOk: applied.models.length > 0 && pipelineMs < 15000 && !result.timedOut && !result.error,
    records: applied.models.length,
    fetched: result.fetched,
    pipelineMs,
    timedOut: result.timedOut,
    error: result.error || null,
    first: applied.models[0] ? {
        id: applied.models[0].id,
        provider: applied.models[0].provider,
        inputPricePer1M: applied.models[0].inputPricePer1M,
        contextLength: applied.models[0].contextLength,
    } : null,
}, null, 2));

if (!applied.models.length) {
    console.error('FAIL: default input produced an empty dataset');
    process.exit(1);
}
if (pipelineMs >= 15000) {
    console.error(`FAIL: default-input pipeline ${pipelineMs}ms exceeded 15s`);
    process.exit(1);
}
if (result.timedOut || result.error) {
    console.error(`FAIL: ${result.error || 'timed out'}`);
    process.exit(1);
}
if (bad.length) {
    console.error('FAIL: records missing required fields');
    process.exit(1);
}
if (!priced.length) {
    console.error('FAIL: no priced or free models in the default snapshot');
    process.exit(1);
}

// Full Actor run with empty INPUT.json — the same path Apify's auto-test uses.
const storage = resolve(root, 'storage');
mkdirSync(resolve(storage, 'key_value_stores/default'), { recursive: true });
writeFileSync(resolve(storage, 'key_value_stores/default/INPUT.json'), '{}');
const actorT0 = Date.now();
const child = spawn(process.execPath, ['src/main.js'], {
    cwd: root,
    env: { ...process.env, APIFY_LOCAL_STORAGE_DIR: storage, APIFY_HEADLESS: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
});
let stdout = '';
let stderr = '';
child.stdout.on('data', (d) => { stdout += d; process.stdout.write(d); });
child.stderr.on('data', (d) => { stderr += d; process.stderr.write(d); });
const exitCode = await new Promise((resolve) => child.on('close', resolve));
const actorMs = Date.now() - actorT0;
if (exitCode !== 0) {
    console.error(`FAIL: Actor exit ${exitCode} in ${actorMs}ms\n${stderr}`);
    process.exit(1);
}
if (actorMs >= 15000) {
    console.error(`FAIL: Actor default-input run ${actorMs}ms exceeded 15s`);
    process.exit(1);
}
const datasetDir = resolve(storage, 'datasets/default');
const datasetFiles = existsSync(datasetDir)
    ? (await import('node:fs')).readdirSync(datasetDir).filter((f) => f.endsWith('.json') && f !== '__metadata__.json')
    : [];
if (datasetFiles.length === 0) {
    console.error('FAIL: Actor default input wrote no dataset records');
    process.exit(1);
}
const outputPath = resolve(storage, 'key_value_stores/default/OUTPUT.json');
const output = existsSync(outputPath) ? JSON.parse(readFileSync(outputPath, 'utf8')) : null;
writeFileSync(resolve(outDir, 'actor-smoke.json'), JSON.stringify({ exitCode, actorMs, datasetRecords: datasetFiles.length, output }, null, 2));

console.log(`PASS live smoke: pipeline ${applied.models.length} records in ${pipelineMs}ms; Actor ${datasetFiles.length} records in ${actorMs}ms`);
