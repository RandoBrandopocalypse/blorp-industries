#!/usr/bin/env node
import { writeFileSync, mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { fetchDefiLlama } from '../src/sources.js';
import { normalizeProtocol } from '../src/normalize.js';
import { applyFilters } from '../src/filter.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'test-results');
mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const result = await fetchDefiLlama({ mode: 'protocols', requestTimeoutMs: 12000, sourceTimeoutMs: 14000 });
const protocols = (result.protocols || []).map(normalizeProtocol).filter(Boolean);
const applied = applyFilters({ protocols, yields: [], filters: {}, mode: 'protocols', maxResults: 50 });
const pipelineMs = Date.now() - t0;
const items = applied.items;
const bad = items.filter((d) => ['type', 'name', 'tvlUsd', 'url', 'source'].some((k) => d[k] == null || d[k] === ''));

writeFileSync(resolve(outDir, 'smoke-summary.json'), JSON.stringify({ finishedAt: new Date().toISOString(), input: {}, pipelineMs, output: items.length, fetchMs: result.ms, timedOut: result.timedOut, rawProtocols: result.protocols.length, topTvl: items[0]?.tvlUsd }, null, 2));
writeFileSync(resolve(root, 'example-dataset.json'), JSON.stringify(items, null, 2));
writeFileSync(resolve(outDir, 'example-dataset.json'), JSON.stringify(items, null, 2));
console.log(JSON.stringify({ pipelineOk: items.length > 0 && pipelineMs < 15000 && !result.timedOut, records: items.length, pipelineMs, rawProtocols: result.protocols.length, first: items[0] ? { name: items[0].name, category: items[0].category, tvlUsd: items[0].tvlUsd } : null }, null, 2));

if (!items.length) { console.error('FAIL: default input produced an empty dataset'); process.exit(1); }
if (pipelineMs >= 15000) { console.error(`FAIL: pipeline ${pipelineMs}ms exceeded 15s`); process.exit(1); }
if (result.timedOut) { console.error('FAIL: timed out'); process.exit(1); }
if (bad.length) { console.error('FAIL: records missing required fields', bad[0]); process.exit(1); }
if (!(items[0].tvlUsd > 0)) { console.error('FAIL: top protocol has no TVL'); process.exit(1); }

const storage = resolve(root, 'storage');
mkdirSync(resolve(storage, 'key_value_stores/default'), { recursive: true });
writeFileSync(resolve(storage, 'key_value_stores/default/INPUT.json'), '{}');
const actorT0 = Date.now();
const child = spawn(process.execPath, ['src/main.js'], { cwd: root, env: { ...process.env, APIFY_LOCAL_STORAGE_DIR: storage, APIFY_HEADLESS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.on('data', (d) => process.stdout.write(d));
let stderr = '';
child.stderr.on('data', (d) => { stderr += d; process.stderr.write(d); });
const exitCode = await new Promise((resolve) => child.on('close', resolve));
const actorMs = Date.now() - actorT0;
if (exitCode !== 0) { console.error(`FAIL: Actor exit ${exitCode} in ${actorMs}ms\n${stderr}`); process.exit(1); }
if (actorMs >= 15000) { console.error(`FAIL: Actor default-input run ${actorMs}ms exceeded 15s`); process.exit(1); }
const datasetDir = resolve(storage, 'datasets/default');
const datasetFiles = existsSync(datasetDir) ? readdirSync(datasetDir).filter((f) => f.endsWith('.json') && f !== '__metadata__.json') : [];
if (datasetFiles.length === 0) { console.error('FAIL: Actor default input wrote no dataset records'); process.exit(1); }
const outputPath = resolve(storage, 'key_value_stores/default/OUTPUT.json');
const output = existsSync(outputPath) ? JSON.parse(readFileSync(outputPath, 'utf8')) : null;
writeFileSync(resolve(outDir, 'actor-smoke.json'), JSON.stringify({ exitCode, actorMs, datasetRecords: datasetFiles.length, output }, null, 2));
console.log(`PASS live smoke: pipeline ${items.length} records in ${pipelineMs}ms; Actor ${datasetFiles.length} records in ${actorMs}ms`);
