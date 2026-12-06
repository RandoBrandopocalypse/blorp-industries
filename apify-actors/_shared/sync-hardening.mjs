#!/usr/bin/env node
// Copies apify-actors/_shared/hardening.js into every Actor's src/hardening.js.
// Each Actor is built on Apify from its own folder, so the copies must exist;
// this script keeps them byte-identical to the one canonical file.
// Usage: node apify-actors/_shared/sync-hardening.mjs          (write copies)
//        node apify-actors/_shared/sync-hardening.mjs --check  (CI: fail on drift)
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const shared = dirname(fileURLToPath(import.meta.url));
const actorsDir = resolve(shared, '..');
const canonicalPath = join(shared, 'hardening.js');
const canonical = readFileSync(canonicalPath);
const check = process.argv.includes('--check');

const actors = readdirSync(actorsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(actorsDir, d.name, 'package.json')))
    .map((d) => d.name)
    .sort();

const drifted = [];
for (const actor of actors) {
    const target = join(actorsDir, actor, 'src', 'hardening.js');
    const same = existsSync(target) && readFileSync(target).equals(canonical);
    if (same) continue;
    if (check) drifted.push(`apify-actors/${actor}/src/hardening.js`);
    else writeFileSync(target, canonical);
}

if (drifted.length) {
    console.error(`hardening.js drift in ${drifted.length} Actor(s):\n  ${drifted.join('\n  ')}`);
    console.error('Edit apify-actors/_shared/hardening.js, then run: node apify-actors/_shared/sync-hardening.mjs');
    process.exit(1);
}
console.log(`hardening.js: ${actors.length} Actor copies match apify-actors/_shared/hardening.js`);
