// Fetchers for the three public job-board APIs. Read-only GET requests only.
//  Greenhouse: https://developers.greenhouse.io/job-board.html
//  Lever:      https://github.com/lever/postings-api
//  Ashby:      https://developers.ashbyhq.com/docs/public-job-posting-api

const UA = 'ai-jobs-radar/2.2 (+https://apify.com; public job-board API reader)';

async function getJson(url, { retries = 1, timeoutMs = 20000 } = {}) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            const res = await fetch(url, {
                headers: { 'User-Agent': UA, Accept: 'application/json' },
                signal: AbortSignal.timeout(timeoutMs),
            });
            if (res.status === 404) {
                const err = new Error(`404 Not Found: ${url}`);
                err.notFound = true;
                throw err;
            }
            if (res.status === 429 || res.status >= 500) {
                const err = new Error(`HTTP ${res.status} from ${url}`);
                const ra = Number(res.headers.get('retry-after'));
                err.waitMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra, 15) * 1000 : 0;
                throw err;
            }
            if (!res.ok) {
                const err = new Error(`HTTP ${res.status} from ${url}`);
                err.fatal = true;
                throw err;
            }
            return await res.json();
        } catch (err) {
            lastErr = err;
            if (err.notFound || err.fatal) throw err;
            // Exponential backoff with jitter; honors Retry-After on 429 (Greenhouse rate-limits bursts).
            const backoff = err.waitMs || Math.min(10000, 1500 * 2 ** attempt) + Math.floor(Math.random() * 500);
            if (attempt < retries) await new Promise((r) => setTimeout(r, backoff));
        }
    }
    throw lastErr;
}

const decode = (s) => s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

// Greenhouse returns HTML-escaped HTML, so decode, strip tags, then decode once more.
export function htmlToText(html) {
    if (!html) return '';
    return decode(decode(String(html))
        .replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' '))
        .replace(/[ \t]+/g, ' ')
        .replace(/\n\s*\n+/g, '\n')
        .trim();
}

const isRemoteText = (s) => /\bremote\b/i.test(s || '');

export async function fetchGreenhouse(slug, companyName, { needContent = true } = {}) {
    const q = needContent ? "?content=true" : "";
    const data = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs${q}`);
    return (data.jobs || []).map((j) => {
        const offices = (j.offices || []).map((o) => o.location || o.name).filter(Boolean);
        const location = j.location?.name || offices[0] || '';
        return {
            jobKey: `greenhouse:${slug}:${j.id}`,
            source: 'greenhouse',
            boardSlug: slug,
            company: companyName,
            jobId: String(j.id),
            title: j.title,
            department: (j.departments || []).map((d) => d.name).join(', '),
            team: '',
            location,
            allLocations: [...new Set([location, ...offices].filter(Boolean))],
            isRemote: isRemoteText(location) || offices.some(isRemoteText),
            workplaceType: isRemoteText(location) ? 'Remote' : '',
            employmentType: '',
            compensation: '',
            url: j.absolute_url,
            applyUrl: j.absolute_url,
            publishedAt: j.first_published || null,
            updatedAt: j.updated_at || null,
            description: htmlToText(j.content),
        };
    });
}

export async function fetchLever(slug, companyName) {
    const out = [];
    const limit = 100;
    for (let skip = 0; skip < 20000; skip += limit) {
        const page = await getJson(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json&skip=${skip}&limit=${limit}`);
        if (!Array.isArray(page)) break;
        for (const j of page) {
            const c = j.categories || {};
            const locs = c.allLocations?.length ? c.allLocations : [c.location].filter(Boolean);
            const desc = [j.descriptionPlain, ...(j.lists || []).map((l) => `${l.text}\n${htmlToText(l.content)}`), j.additionalPlain]
                .filter(Boolean).join('\n');
            out.push({
                jobKey: `lever:${slug}:${j.id}`,
                source: 'lever',
                boardSlug: slug,
                company: companyName,
                jobId: j.id,
                title: j.text,
                department: c.department || '',
                team: c.team || '',
                location: c.location || '',
                allLocations: locs,
                isRemote: j.workplaceType === 'remote' || locs.some(isRemoteText),
                workplaceType: j.workplaceType ? j.workplaceType[0].toUpperCase() + j.workplaceType.slice(1) : '',
                employmentType: c.commitment || '',
                compensation: j.salaryRange
                    ? `${j.salaryRange.currency || ''} ${j.salaryRange.min ?? ''}-${j.salaryRange.max ?? ''} ${j.salaryRange.interval || ''}`.trim()
                    : '',
                url: j.hostedUrl,
                applyUrl: j.applyUrl || j.hostedUrl,
                publishedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
                updatedAt: null,
                description: desc,
            });
        }
        if (page.length < limit) break;
    }
    return out;
}

export async function fetchAshby(slug, companyName) {
    const data = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`);
    return (data.jobs || [])
        .filter((j) => j.isListed !== false) // unlisted = direct-link only; respect the board's choice
        .map((j) => {
            const secondary = (j.secondaryLocations || []).map((s) => s.location).filter(Boolean);
            const id = j.id || (j.jobUrl || '').split('/').pop();
            return {
                jobKey: `ashby:${slug}:${id}`,
                source: 'ashby',
                boardSlug: slug,
                company: companyName,
                jobId: id,
                title: j.title,
                department: j.department || '',
                team: j.team || '',
                location: j.location || '',
                allLocations: [...new Set([j.location, ...secondary].filter(Boolean))],
                isRemote: j.workplaceType === 'Remote' || (j.isRemote === true && j.workplaceType !== 'Hybrid') || isRemoteText(j.location),
                workplaceType: j.workplaceType || '',
                employmentType: j.employmentType || '',
                compensation: j.compensation?.scrapeableCompensationSalarySummary || j.compensation?.compensationTierSummary || '',
                url: j.jobUrl,
                applyUrl: j.applyUrl || j.jobUrl,
                publishedAt: j.publishedAt || null,
                updatedAt: null,
                description: j.descriptionPlain || htmlToText(j.descriptionHtml),
            };
        });
}

export const FETCHERS = { greenhouse: fetchGreenhouse, lever: fetchLever, ashby: fetchAshby };

// Parse "ats:slug|Name", "ats:slug", or bare "slug" (auto-detect).
export function parseCompany(entry) {
    const raw = String(entry || '').trim();
    if (!raw) return null;
    const [left, name] = raw.split('|').map((s) => s.trim());
    let ats = null;
    let slug = left;
    const m = left.match(/^(greenhouse|lever|ashby):(.+)$/i);
    if (m) { ats = m[1].toLowerCase(); slug = m[2].trim(); }
    if (!/^[A-Za-z0-9._-]+$/.test(slug)) return { error: `Invalid board slug "${slug}"`, raw };
    return { ats, slug, name: name || slug, raw };
}

export async function fetchCompany(c, opts = {}) {
    if (c.ats) return { ats: c.ats, jobs: await FETCHERS[c.ats](c.slug, c.name, opts) };
    // Auto-detect: try each ATS; take the first board with jobs, else the first that answered.
    const errors = [];
    let emptyHit = null;
    for (const ats of ['greenhouse', 'ashby', 'lever']) {
        try {
            const jobs = await FETCHERS[ats](c.slug, c.name, opts);
            if (jobs.length) return { ats, jobs };
            emptyHit = emptyHit || { ats, jobs };
        } catch (err) {
            errors.push(`${ats}: ${err.message}`);
        }
    }
    if (emptyHit) return emptyHit;
    const err = new Error(`No public Greenhouse/Ashby/Lever board found for "${c.slug}" (${errors.join('; ')})`);
    err.notFound = true;
    throw err;
}
