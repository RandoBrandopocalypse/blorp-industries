#!/usr/bin/env node
// Live smoke test against the official HN Algolia API with default input {}.
import { writeFileSync, mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { fetchLeads } from '../src/sources.js';
import { normalizeJobs, normalizeShowMany } from '../src/normalize.js';
import { applyLeadFilters } from '../src/filter.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'test-results');
mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const input = {}; // default mode is both
const result = await fetchLeads({
    mode: 'both',
    showLimit: 50,
    requestTimeoutMs: 10000,
    sourceTimeoutMs: 12000,
});
const jobs = normalizeJobs(result.comments, result.thread || {});
const launches = normalizeShowMany(result.showHits);
const applied = applyLeadFilters({
    jobs,
    launches,
    filters: { keywords: [], remoteOnly: false, minPoints: 0 },
    mode: 'both',
    maxResults: 50,
});
const pipelineMs = Date.now() - t0;

const required = ['type', 'id', 'hnUrl', 'source'];
const bad = applied.items.filter((m) => required.some((k) => !m[k]));
const jobCount = applied.items.filter((i) => i.type === 'who_is_hiring').length;
const showCount = applied.items.filter((i) => i.type === 'show_hn').length;

writeFileSync(resolve(outDir, 'smoke-summary.json'), JSON.stringify({
    finishedAt: new Date().toISOString(),
    input,
    fetchMs: result.ms,
    pipelineMs,
    timedOut: result.timedOut,
    error: result.error,
    thread: result.thread,
    rawShowHits: result.showHits.length,
    rawHiringComments: result.comments.length,
    jobsNormalized: jobs.length,
    launchesNormalized: launches.length,
    output: applied.items.length,
    jobCount,
    showCount,
}, null, 2));
writeFileSync(resolve(root, 'example-dataset.json'), JSON.stringify(applied.items, null, 2));
writeFileSync(resolve(outDir, 'example-dataset.json'), JSON.stringify(applied.items, null, 2));

console.log(JSON.stringify({
    pipelineOk: applied.items.length > 0 && pipelineMs < 15000 && !result.timedOut,
    records: applied.items.length,
    jobCount,
    showCount,
    threadTitle: result.thread?.title || null,
    pipelineMs,
    timedOut: result.timedOut,
    error: result.error || null,
    first: applied.items[0] ? { type: applied.items[0].type, title: applied.items[0].title, company: applied.items[0].company } : null,
}, null, 2));

if (!applied.items.length) {
    console.error('FAIL: default input produced an empty dataset');
    process.exit(1);
}
if (pipelineMs >= 10000) {
    console.error(`FAIL: default-input pipeline ${pipelineMs}ms exceeded 10s`);
    process.exit(1);
}
if (result.timedOut && !applied.items.length) {
    console.error('FAIL: timed out with no records');
    process.exit(1);
}
if (bad.length) {
    console.error('FAIL: records missing required fields');
    process.exit(1);
}
if (jobCount < 1 || showCount < 1) {
    console.error(`FAIL: default both-mode mix was unbalanced or missing a type (jobs=${jobCount}, show=${showCount})`);
    process.exit(1);
}
if (jobs.filter((j) => j.company).length < 5) {
    console.error('FAIL: too few parsed company names in hiring comments');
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
    ? readdirSync(datasetDir).filter((f) => f.endsWith('.json') && f !== '__metadata__.json')
    : [];
if (datasetFiles.length === 0) {
    console.error('FAIL: Actor default input wrote no dataset records');
    process.exit(1);
}
const outputPath = resolve(storage, 'key_value_stores/default/OUTPUT.json');
const output = existsSync(outputPath) ? JSON.parse(readFileSync(outputPath, 'utf8')) : null;
writeFileSync(resolve(outDir, 'actor-smoke.json'), JSON.stringify({ exitCode, actorMs, datasetRecords: datasetFiles.length, output }, null, 2));

console.log(`PASS live smoke: pipeline ${applied.items.length} records in ${pipelineMs}ms (${jobCount} jobs, ${showCount} show); Actor ${datasetFiles.length} records in ${actorMs}ms`);
