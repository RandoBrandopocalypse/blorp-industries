#!/usr/bin/env node
// Build a single-file Web IDE paste from the modular src/*.js files.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dest = resolve(root, 'web-ide-paste');
mkdirSync(resolve(dest, 'src'), { recursive: true });
mkdirSync(resolve(dest, '.actor'), { recursive: true });

const stripModule = (src) => src
    .replace(/^import\s+[^;]+;\s*$/gm, '')
    .replace(/^export\s+\{[^}]+\}\s*;?\s*$/gm, '')
    .replace(/^export\s+async\s+function/gm, 'async function')
    .replace(/^export\s+function/gm, 'function')
    .replace(/^export\s+const/gm, 'const')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const header = `// OpenAlex Academic Research & Grant Funder Radar — single-file paste for the Apify Web IDE.
// Generated from src/*.js. Do not edit by hand; run: npm run bundle
import { Actor, log } from 'apify';

`;

const order = ['normalize.js', 'filter.js', 'sources.js'];
const parts = [header];
for (const file of order) {
    const raw = readFileSync(resolve(root, 'src', file), 'utf8');
    parts.push(`// ---- ${file} ----\n${stripModule(raw)}\n`);
}
const main = readFileSync(resolve(root, 'src/main.js'), 'utf8');
parts.push(`// ---- main.js ----\n${stripModule(main)}\n`);
const bundled = parts.join('\n').replace(/\n{3,}/g, '\n\n');
writeFileSync(resolve(dest, 'src/main.js'), bundled);

for (const file of ['input_schema.json', 'dataset_schema.json', 'output_schema.json', 'actor.json']) {
    copyFileSync(resolve(root, '.actor', file), resolve(dest, '.actor', file));
}
copyFileSync(resolve(root, 'README.md'), resolve(dest, 'README.md'));
copyFileSync(resolve(root, 'Dockerfile'), resolve(dest, 'Dockerfile'));
copyFileSync(resolve(root, 'package.json'), resolve(dest, 'package.json'));
if (existsSync(resolve(root, 'logo.png'))) copyFileSync(resolve(root, 'logo.png'), resolve(dest, 'logo.png'));
console.log('bundled', bundled.length, 'bytes -> web-ide-paste/src/main.js');
