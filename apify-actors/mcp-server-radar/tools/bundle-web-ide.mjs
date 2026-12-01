#!/usr/bin/env node
// Build a single-file Web IDE paste from the modular src/*.js files.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dest = resolve(root, 'web-ide-paste');
mkdirSync(resolve(dest, 'src'), { recursive: true });
mkdirSync(resolve(dest, '.actor'), { recursive: true });

const stripModule = (src, isMain = false) => src
    .replace(/^import\s+[^;]+;\s*$/gm, '')
    .replace(/^export\s+\{[^}]+\}\s*;?\s*$/gm, '')
    .replace(/^export\s+async\s+function/gm, 'async function')
    .replace(/^export\s+function/gm, 'function')
    .replace(/^export\s+const/gm, 'const')
    .replace(/^export\s+async function/gm, 'async function')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const header = `// MCP Server Radar — single-file paste for the Apify Web IDE.
// Generated from src/*.js. Do not edit by hand; run: npm run bundle
import { Actor, log } from 'apify';

`;

const order = ['classify.js', 'normalize.js', 'filter.js', 'sources.js'];
const parts = [header];
for (const file of order) {
    const raw = readFileSync(resolve(root, 'src', file), 'utf8');
    parts.push(`// ---- ${file} ----\n${stripModule(raw)}\n`);
}
const main = readFileSync(resolve(root, 'src/main.js'), 'utf8');
// main already imports Actor; drop those imports and keep the rest (top-level await).
parts.push(`// ---- main.js ----\n${stripModule(main, true)}\n`);
const bundled = parts.join('\n').replace(/\n{3,}/g, '\n\n');
writeFileSync(resolve(dest, 'src/main.js'), bundled);
copyFileSync(resolve(root, '.actor/input_schema.json'), resolve(dest, '.actor/input_schema.json'));
copyFileSync(resolve(root, 'README.md'), resolve(dest, 'README.md'));
copyFileSync(resolve(root, 'Dockerfile'), resolve(dest, 'Dockerfile'));
copyFileSync(resolve(root, 'package.json'), resolve(dest, 'package.json'));
copyFileSync(resolve(root, '.actor/actor.json'), resolve(dest, '.actor/actor.json'));
console.log('bundled', bundled.length, 'bytes -> web-ide-paste/src/main.js');
