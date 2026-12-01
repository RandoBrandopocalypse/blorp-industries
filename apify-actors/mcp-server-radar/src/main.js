import './hardening.js'; // v1.1 safety + quality layer: must stay the first import
import { Actor, log } from 'apify';
import { fetchOfficialRegistry, DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_SOURCE_TIMEOUT_MS } from './sources.js';
import { normalizeMany } from './normalize.js';
import { matchesFilters, dedupe, diffNew, updateSeen } from './filter.js';
import { CATEGORIES } from './classify.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const {
    search = '',
    keywords = [],
    excludeKeywords = [],
    categories = [],
    transports = [],
    deployment = 'any',
    publishers = [],
    hasRepository = false,
    hasWebsite = false,
    includeDeprecated = false,
    includeDeleted = false,
    updatedWithinDays = 0,
    publishedWithinDays = 0,
    updatedSince = '',
    mode = 'all',
    includeUpdated = false,
    firstRunBehavior = 'outputAll',
    stateKey = 'default',
    maxResults = 100,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    sourceTimeoutMs = DEFAULT_SOURCE_TIMEOUT_MS,
    webhookUrl = '',
    webhookFormat = 'json',
    notifyEmail = '',
} = input;

const badCats = (categories || []).filter((c) => !CATEGORIES.includes(c));
if (badCats.length) log.warning(`Unknown categories ignored: ${badCats.join(', ')}. Valid: ${CATEGORIES.join(', ')}`);

const q = String(search || '').trim();
if (q && q.length < 3) log.warning(`search="${q}" is shorter than 3 characters; the official API will ignore it.`);

const filters = {
    keywords,
    excludeKeywords,
    categories: (categories || []).filter((c) => CATEGORIES.includes(c)),
    transports,
    deployment: deployment || 'any',
    publishers,
    hasRepository: Boolean(hasRepository),
    hasWebsite: Boolean(hasWebsite),
    includeDeprecated: Boolean(includeDeprecated),
    includeDeleted: Boolean(includeDeleted),
    updatedWithinDays: Number(updatedWithinDays) || 0,
    publishedWithinDays: Number(publishedWithinDays) || 0,
    searchDescription: true,
};

const nowIso = new Date().toISOString();
const cap = Math.max(1, Math.min(50000, Number(maxResults) || 100));
const reqMs = Math.max(3000, Math.min(30000, Number(requestTimeoutMs) || DEFAULT_REQUEST_TIMEOUT_MS));
const srcMs = Math.max(5000, Math.min(240000, Number(sourceTimeoutMs) || DEFAULT_SOURCE_TIMEOUT_MS));

const safeKey = `SEEN-${String(stateKey).replace(/[^A-Za-z0-9!\-_.'()]/g, '_').slice(0, 200)}`;
const stateStore = await Actor.openKeyValueStore('mcp-radar-state');
const prev = await stateStore.getValue(safeKey);
const isFirstRun = !prev;
const seen = prev?.seen || {};

// In alert mode, after the first run, ask the official API for records updated
// since the last run so we don't walk the whole 20k+ catalog every day.
let since = String(updatedSince || '').trim();
if (!since && mode === 'new' && !isFirstRun && prev?.updatedAt && !filters.updatedWithinDays && !filters.publishedWithinDays) {
    since = prev.updatedAt;
}

log.info(`Fetching official MCP registry (mode=${mode}, search=${q || '(all)'}, updatedSince=${since || '(none)'}, maxResults=${cap}).`);

const fetchResult = await fetchOfficialRegistry({
    search: q,
    updatedSince: since,
    version: 'latest',
    includeDeleted: filters.includeDeleted,
    requestTimeoutMs: reqMs,
    sourceTimeoutMs: srcMs,
    maxPages: 500,
    // Fetch a little past cap so client-side filters still have room to work.
    maxRecords: Math.min(50000, cap * 5),
});

if (fetchResult.error) log.warning(`Registry fetch ended early: ${fetchResult.error}`);
log.info(`Registry returned ${fetchResult.fetched} raw records in ${fetchResult.pages} page(s), ${fetchResult.ms}ms (timedOut=${fetchResult.timedOut}, truncated=${fetchResult.truncated}).`);

const normalized = normalizeMany(fetchResult.servers, { nowIso });
const matched = dedupe(normalized.filter((s) => matchesFilters(s, filters)));

let output;
if (mode === 'all') {
    output = matched;
} else if (isFirstRun && firstRunBehavior === 'baselineOnly') {
    output = [];
    log.info('First run with firstRunBehavior=baselineOnly: saved a baseline, no servers output. The next run reports only new servers.');
} else {
    output = diffNew(matched, seen, { includeUpdated: Boolean(includeUpdated) });
}

const truncatedToMax = output.length > cap;
output = output.slice(0, cap);

const nextSeen = updateSeen(seen, normalized, {
    nowIso,
    scanComplete: fetchResult.scanComplete && !truncatedToMax && mode === 'all' && !q && !since && !filters.updatedWithinDays,
});
// Always remember servers we actually observed this run (normalized), even on a partial scan.
log.info(`Matched ${matched.length} servers (outputting ${output.length}). Saving alert state (${Object.keys(nextSeen).length} seen)...`);
await stateStore.setValue(safeKey, { updatedAt: nowIso, count: Object.keys(nextSeen).length, seen: nextSeen });

let pushed = 0;
let chargeLimitHit = false;
for (const s of output) {
    const item = {
        name: s.name,
        title: s.title,
        description: s.description,
        version: s.version,
        publisher: s.publisher,
        categories: s.categories,
        status: s.status,
        publishedAt: s.publishedAt,
        updatedAt: s.updatedAt,
        websiteUrl: s.websiteUrl,
        repositoryUrl: s.repositoryUrl,
        repositorySource: s.repositorySource,
        repositorySubfolder: s.repositorySubfolder,
        registryUrl: s.registryUrl,
        isRemote: s.isRemote,
        isPackage: s.isPackage,
        transports: s.transports,
        remoteUrls: s.remoteUrls,
        packages: s.packages,
        installHint: s.installHint,
        firstSeenAt: seen[s.serverKey]?.firstSeen || nowIso,
        isNew: !seen[s.serverKey],
        isUpdated: Boolean(seen[s.serverKey] && s.updatedAt && s.updatedAt > (seen[s.serverKey].updatedAt || '')),
        source: s.source,
        serverKey: s.serverKey,
    };
    const res = await Actor.pushData(item);
    pushed++;
    if (res && res.eventChargeLimitReached) {
        chargeLimitHit = true;
        log.info('Your max-charge limit for this run was reached; stopping.');
        break;
    }
}

const notify = { webhook: null, email: null };
const pushedItems = output.slice(0, pushed);
function alertText(items) {
    const lines = [`${items.length} MCP server(s) as of ${nowIso.slice(0, 16).replace('T', ' ')} UTC`, ''];
    for (const s of items.slice(0, 50)) {
        const flag = s && !seen[s.serverKey] ? 'NEW' : 'UPD';
        lines.push(`- [${flag}] ${s.title || s.name} (${s.name})  ${s.transports.join(', ') || 'n/a'}`);
        if (s.description) lines.push(`  ${s.description.slice(0, 180)}`);
        lines.push(`  ${s.websiteUrl || s.repositoryUrl || s.registryUrl}`);
    }
    if (items.length > 50) lines.push(`  ...and ${items.length - 50} more (see the dataset)`);
    return lines.join('\n');
}

if (pushedItems.length) {
    const text = alertText(pushedItems);
    await Actor.setValue('ALERT_TEXT', text, { contentType: 'text/plain; charset=utf-8' });
    if (webhookUrl) {
        try {
            const short = text.length > 1900 ? `${text.slice(0, 1850)}\n...(truncated, see dataset)` : text;
            const body = webhookFormat === 'slack' ? { text: short }
                : webhookFormat === 'discord' ? { content: short }
                    : { newServers: pushedItems.length, generatedAt: nowIso, servers: pushedItems };
            const res = await fetch(webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
                signal: AbortSignal.timeout(20000),
            });
            notify.webhook = { ok: res.ok, status: res.status };
            log.info(`Webhook POST -> HTTP ${res.status}`);
        } catch (err) {
            notify.webhook = { ok: false, error: err.message };
            log.warning(`Webhook failed: ${err.message}`);
        }
    }
    if (notifyEmail) {
        try {
            await Actor.call('apify/send-mail', {
                to: notifyEmail,
                subject: `MCP Server Radar: ${pushedItems.length} server(s)`,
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

const summary = {
    finishedAt: new Date().toISOString(),
    mode,
    isFirstRun,
    search: q || null,
    updatedSince: since || null,
    fetched: fetchResult.fetched,
    pages: fetchResult.pages,
    fetchMs: fetchResult.ms,
    timedOut: fetchResult.timedOut,
    truncated: fetchResult.truncated || truncatedToMax,
    fetchError: fetchResult.error || null,
    afterNormalize: normalized.length,
    matchingFilters: matched.length,
    serversOutput: pushed,
    truncatedToMaxResults: truncatedToMax,
    chargeLimitHit,
    notify,
    source: fetchResult.source,
};
await Actor.setValue('OUTPUT', summary);
log.info(`Done. Fetched ${fetchResult.fetched}, matched ${matched.length}, output ${pushed}${isFirstRun ? ' (first run)' : ''}.`);
await Actor.exit({
    statusMessage: mode === 'new' && !isFirstRun
        ? `${pushed} NEW server(s) since the last alert run (profile "${stateKey}"). Use mode "all" for a full snapshot.`
        : `Done: ${pushed} server(s) written (${matched.length} matched your filters).`,
});
