import './hardening.js'; // v2.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { DEFAULT_COMPANIES } from './companies.js';
import { parseCompany, fetchCompany } from './sources.js';
import { matchesFilters, diffNew, updateSeen, dedupe } from './filter.js';
import { enrich, isExcludedBoard, ROLE_CATEGORIES } from './classify.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const {
    companies: companiesInput = [],
    keywords = [],
    excludeKeywords = [],
    excludeCompanies = [],
    departments = [],
    locations = [],
    locationContains = [],
    remoteUS = false,
    roleCategories = [],
    minSalaryUsd = 0,
    includeJobsWithoutSalary = false,
    remoteOnly = false,
    includeRemote = true,
    employmentTypes = [],
    postedWithinDays = 0,
    searchDescription = false,
    mode = 'all',
    firstRunBehavior = 'outputAll',
    stateKey = 'default',
    includeDescription = false,
    descriptionMaxChars = 3000,
    maxResults = 100,
    webhookUrl = '',
    webhookFormat = 'json',
    notifyEmail = '',
    maxConcurrency = 8,
    maxRunSeconds = 300,
} = input;

// Fetch budget: stop starting new boards at ~70% of the run-time cap so filtering, state and output
// always finish inside maxRunSeconds. Unfetched boards keep their previous alert state.
const runCapMs = Math.max(30, Math.min(3600, Number.parseInt(maxRunSeconds, 10) || 300)) * 1000;
const fetchDeadline = Date.now() + Math.floor(runCapMs * 0.7);
let boardsSkippedForTime = 0;

const badCats = roleCategories.filter((c) => !ROLE_CATEGORIES.includes(c));
if (badCats.length) log.warning(`Unknown roleCategories ignored: ${badCats.join(', ')}. Valid: ${ROLE_CATEGORIES.join(', ')}`);
const filters = {
    keywords, excludeKeywords, departments, excludeCompanies,
    locationContains: [...locationContains, ...locations], // "locations" kept as a v1 alias
    remoteUS, roleCategories: roleCategories.filter((c) => ROLE_CATEGORIES.includes(c)),
    minSalaryUsd: Number(minSalaryUsd) || 0, includeJobsWithoutSalary,
    remoteOnly, includeRemote, employmentTypes, postedWithinDays, searchDescription,
};
const companies = Array.isArray(companiesInput) && companiesInput.length ? companiesInput : DEFAULT_COMPANIES;
const nowIso = new Date().toISOString();

// ---- 1. Parse the board list ------------------------------------------------
const parsed = [];
const seenBoards = new Set();
for (const entry of companies) {
    const c = parseCompany(entry);
    if (!c) continue;
    if (c.error) { log.warning(c.error); continue; }
    if (isExcludedBoard(c.slug, c.name, excludeCompanies)) { log.info(`Skipped "${c.raw}": matches your excludeCompanies list.`); continue; }
    const id = `${c.ats || 'auto'}:${c.slug.toLowerCase()}`;
    if (seenBoards.has(id)) continue;
    seenBoards.add(id);
    parsed.push(c);
}
if (!parsed.length) {
    await Actor.fail('No valid companies in input. Use entries like "greenhouse:xai|xAI", "ashby:openai", or a bare slug.');
}
log.info(`Checking ${parsed.length} job boards (mode=${mode}).`);

// ---- 2. Fetch every board (small concurrency, polite) ----------------------
const perSource = {};
const failedPrefixes = [];
const allJobs = [];
const queue = [...parsed];
async function worker() {
    while (queue.length) {
        const c = queue.shift();
        if (Date.now() > fetchDeadline) {
            boardsSkippedForTime++;
            const ats = c.ats || 'auto';
            perSource[`${ats}:${c.slug}`] = { company: c.name, ats, fetched: 0, ok: false, error: 'skipped: run-time budget' };
            if (c.ats) failedPrefixes.push(`${c.ats}:${c.slug}:`);
            else failedPrefixes.push(...['greenhouse', 'ashby', 'lever'].map((a) => `${a}:${c.slug}:`));
            continue;
        }
        const t0 = Date.now();
        try {
            const needContent = Boolean(includeDescription || searchDescription || filters.minSalaryUsd > 0);
            const { ats, jobs } = await Promise.race([
                fetchCompany(c, { needContent }),
                new Promise((_, rej) => setTimeout(() => rej(new Error("Board timeout after 40s")), 40000)),
            ]);
            for (const raw of jobs) {
                const ej = enrich(raw);
                if (!includeDescription && !searchDescription) ej.description = "";
                allJobs.push(ej);
            }
            perSource[`${ats}:${c.slug}`] = { company: c.name, ats, fetched: jobs.length, ms: Date.now() - t0, ok: true };
            log.info(`${c.name} (${ats}:${c.slug}): ${jobs.length} open jobs`);
        } catch (err) {
            const ats = c.ats || 'auto';
            perSource[`${ats}:${c.slug}`] = { company: c.name, ats, fetched: 0, ms: Date.now() - t0, ok: false, error: err.message };
            if (c.ats) failedPrefixes.push(`${c.ats}:${c.slug}:`);
            else failedPrefixes.push(...['greenhouse', 'ashby', 'lever'].map((a) => `${a}:${c.slug}:`));
            log.warning(`${c.name}: fetch failed, keeping last run's state for this board. ${err.message}`);
        }
    }
}
// Safety net: if the hard time cap fires while boards are still loading, hardening.js calls this
// to write the best matches collected so far (alert state is NOT advanced, so nothing is lost).
let finalPushStarted = false;
globalThis.__radarFlush = async () => {
    if (finalPushStarted) return;
    finalPushStarted = true;
    const partial = dedupe(allJobs).filter((j) => matchesFilters(j, filters));
    const cap = Math.max(1, Math.min(5000, Number(maxResults) || 100));
    const prevState = mode === 'all' ? null : await (await Actor.openKeyValueStore('job-alerts-state')).getValue(`SEEN-${String(stateKey).replace(/[^A-Za-z0-9!\-_.'()]/g, '_').slice(0, 200)}`);
    const list = (mode === 'all' || !prevState) ? partial : diffNew(partial, prevState.seen || {});
    const items = list.slice(0, cap).map((j) => toItem(j, prevState?.seen || {}));
    if (items.length) await Actor.pushData(items);
    log.warning(`Time cap reached during board fetch: wrote ${items.length} partial result(s) from ${Object.keys(perSource).length} boards.`);
};
await Promise.all(Array.from({ length: Math.max(1, Math.min(16, maxConcurrency)) }, worker));
if (boardsSkippedForTime) log.warning(`${boardsSkippedForTime} board(s) skipped to stay inside maxRunSeconds=${runCapMs / 1000}. Raise maxRunSeconds or maxConcurrency, or list fewer companies.`);

// ---- 3. Filter --------------------------------------------------------------
log.info(`All ${parsed.length} boards finished (${allJobs.length} raw jobs). Deduplicating and filtering...`);
const enriched = dedupe(allJobs);
const matched = enriched.filter((j) => matchesFilters(j, filters));
for (const j of matched) {
    const s = perSource[`${j.source}:${j.boardSlug}`] || perSource[`auto:${j.boardSlug}`];
    if (s) s.matched = (s.matched || 0) + 1;
}

// ---- 4. Diff against the last run ------------------------------------------
const safeKey = `SEEN-${String(stateKey).replace(/[^A-Za-z0-9!\-_.'()]/g, '_').slice(0, 200)}`;
const stateStore = await Actor.openKeyValueStore('job-alerts-state');
const prev = await stateStore.getValue(safeKey);
const isFirstRun = !prev;
const seen = prev?.seen || {};

let output;
if (mode === 'all') {
    output = matched;
} else if (isFirstRun && firstRunBehavior === 'baselineOnly') {
    output = [];
    log.info('First run with firstRunBehavior=baselineOnly: saved a baseline, no jobs output. The next run reports only new jobs.');
} else {
    output = diffNew(matched, seen);
}
// dedupe() already sorted newest-first with a stable jobKey tie-break; filtering keeps that order.
const maxOut = Math.max(1, Math.min(5000, Number(maxResults) || 100));
const truncated = output.length > maxOut;
output = output.slice(0, maxOut);

// Diff state covers every fetched job (not just matches), so widening filters later
// doesn't replay old postings as "new".
const nextSeen = updateSeen(seen, allJobs, failedPrefixes, nowIso);
log.info(`Matched ${matched.length} jobs (outputting ${output.length}). Saving alert state (${Object.keys(nextSeen).length} seen)...`);
await stateStore.setValue(safeKey, { updatedAt: nowIso, count: Object.keys(nextSeen).length, seen: nextSeen });
log.info(`Alert state saved. Pushing ${output.length} dataset item(s)...`);

// ---- 5. Push results (one dataset item = one billable result) --------------
function toItem(j, seen) {
    const item = {
        company: j.company,
        title: j.title,
        department: j.department,
        team: j.team,
        location: j.location,
        allLocations: j.allLocations,
        isRemote: j.isRemote,
        workplaceType: j.workplaceType,
        employmentType: j.employmentType,
        compensation: j.compensation,
        salaryMinUsd: j.salaryMinUsd,
        salaryMaxUsd: j.salaryMaxUsd,
        salaryPeriod: j.salaryPeriod,
        salaryText: j.salaryText,
        roleCategories: j.roleCategories,
        isRemoteUS: j.isRemoteUS,
        url: j.url,
        applyUrl: j.applyUrl,
        publishedAt: j.publishedAt,
        updatedAt: j.updatedAt,
        firstSeenAt: seen[j.jobKey]?.firstSeen || nowIso,
        isNew: !seen[j.jobKey],
        source: j.source,
        boardSlug: j.boardSlug,
        jobId: j.jobId,
        jobKey: j.jobKey,
    };
    if (includeDescription) item.description = (j.description || '').slice(0, descriptionMaxChars);
    return item;
}
finalPushStarted = true;
let pushed = 0;
let chargeLimitHit = false;
for (const j of output) {
    const item = toItem(j, seen);
    const res = await Actor.pushData(item);
    pushed++;
    if (res && res.eventChargeLimitReached) { chargeLimitHit = true; log.info('Your max-charge limit for this run was reached; stopping.'); break; }
}

// ---- 6. Notifications (only when there is something new) -------------------
const notify = { webhook: null, email: null };
const pushedJobs = output.slice(0, pushed);
function alertText(jobs) {
    const byCo = {};
    for (const j of jobs) (byCo[j.company] ||= []).push(j);
    const lines = [`${jobs.length} new job(s) as of ${nowIso.slice(0, 16).replace('T', ' ')} UTC`, ''];
    for (const [co, list] of Object.entries(byCo).sort()) {
        lines.push(`== ${co} (${list.length}) ==`);
        for (const j of list.slice(0, 50)) lines.push(`- ${j.title} | ${j.location || 'n/a'}${j.compensation ? ` | ${j.compensation}` : ''}\n  ${j.url}`);
        if (list.length > 50) lines.push(`  ...and ${list.length - 50} more (see the dataset)`);
        lines.push('');
    }
    return lines.join('\n');
}
if (pushedJobs.length) {
    const text = alertText(pushedJobs);
    await Actor.setValue('ALERT_TEXT', text, { contentType: 'text/plain; charset=utf-8' });
    if (webhookUrl) {
        try {
            const short = text.length > 1900 ? `${text.slice(0, 1850)}\n...(truncated, see dataset)` : text;
            const body = webhookFormat === 'slack' ? { text: short }
                : webhookFormat === 'discord' ? { content: short }
                    : { newJobs: pushedJobs.length, generatedAt: nowIso, jobs: pushedJobs.map(({ description, ...rest }) => rest) };
            const res = await fetch(webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
            notify.webhook = { ok: res.ok, status: res.status };
            log.info(`Webhook POST -> HTTP ${res.status}`);
        } catch (err) {
            notify.webhook = { ok: false, error: err.message };
            log.warning(`Webhook failed: ${err.message}`);
        }
    }
    if (notifyEmail) {
        try {
            // Uses Apify's official send-mail Actor; works on the Apify platform.
            await Actor.call('apify/send-mail', {
                to: notifyEmail,
                subject: `Job alerts: ${pushedJobs.length} new opening(s)`,
                text,
            });
            notify.email = { ok: true, to: notifyEmail };
            log.info(`Email alert sent via apify/send-mail to ${notifyEmail}`);
        } catch (err) {
            notify.email = { ok: false, error: err.message };
            log.warning(`Email alert failed (expected when running locally without an Apify token): ${err.message}`);
        }
    }
}

// ---- 7. Run summary ----------------------------------------------------------
const summary = {
    finishedAt: new Date().toISOString(),
    mode,
    isFirstRun,
    boardsChecked: parsed.length,
    boardsFailed: Object.values(perSource).filter((s) => !s.ok).length,
    boardsSkippedForTime,
    jobsFetched: allJobs.length,
    jobsAfterDedup: enriched.length,
    jobsMatchingFilters: matched.length,
    jobsOutput: pushed,
    truncatedToMaxResults: truncated,
    chargeLimitHit,
    notify,
    perSource,
};
await Actor.setValue('OUTPUT', summary);
log.info(`Done. Fetched ${allJobs.length}, matched ${matched.length}, output ${pushed}${isFirstRun ? ' (first run)' : ''}.`);
const skippedNote = boardsSkippedForTime ? ` ${boardsSkippedForTime} boards skipped for time.` : '';
await Actor.exit({
    statusMessage: mode === 'new' && !isFirstRun
        ? `${pushed} NEW job(s) since the last alert run (profile "${stateKey}"); ${matched.length} currently match your filters. Use mode "all" for a full snapshot.${skippedNote}`
        : `Done: ${pushed} job(s) written (${matched.length} matched your filters across ${parsed.length} boards).${skippedNote}`,
});
