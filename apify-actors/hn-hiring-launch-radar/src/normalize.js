export const SOURCE_ID = 'hn-algolia';
const EMAIL_RE = /[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,24}/gi;
const URL_RE = /https?:\/\/[^\s<>"'`)]+/gi;
const SKIP_EMAIL_RE = /(?:noreply|no-reply|privacy|example\.com|sentry\.io|w3\.org|schema\.org)$/i;
const APPLY_URL_RE = /job|career|apply|lever\.co|greenhouse|ashbyhq|workable|myworkday|smartrecruiters|icims|taleo|boards\.|jobs\.|wellfound|angel\.co|ycombinator\.com\/companies/i;
const SKIP_PIPE_RE = /^(full[-\s]?time|part[-\s]?time|contract(or)?s?|intern(ship|s)?|visa(\s+sponsor(ed|ship))?|equity|salary|competitive|permanent|temporary|freelance|hours?|yoe|years?(\s+of\s+experience)?|benefits?|unlimited pto)\b/i;
const REMOTE_ONLY_RE = /^(remote|fully remote|remote[-\s]?only|remote ok|onsite|on-site|in-office|hybrid|office)\b/i;
const WORK_STYLE_PART_RE = /^(fully\s+)?(remote|onsite|on-site|hybrid|in-office|office)\b/i;
const REQUIREMENT_RE = /\b(required|visa|citizenship|authorized to work|no agencies|no recruiters)\b/i;
const SKIP_APPLY_RE = /arxiv\.org|doi\.org|youtube\.com|youtu\.be|wikipedia\.org|twitter\.com|\bx\.com\//i;
const REMOTE_HINT_RE = /\b(fully\s+remote|remote(?:[-\s]?only)?|work[\s-]*from[\s-]*home|\bwfh\b)\b/i;
const ONSITE_HINT_RE = /\b(on[\s-]?site|in[\s-]?office)\b/i;
const HYBRID_HINT_RE = /\bhybrid\b/i;
const SALARY_RE = /[$€£]\s*\d|\d[\d,.]+\s*(k|usd|eur|gbp|\/\s*(year|yr|month|mo|hour|hr))/i;

export function decodeEntities(input) {
    let s = String(input ?? '');
    // Numeric entities first, then named. Run twice so &amp;#x2F; still resolves.
    for (let i = 0; i < 2; i++) {
        s = s
            .replace(/&#x([0-9a-f]+);/gi, (_, n) => {
                const code = parseInt(n, 16);
                return Number.isFinite(code) ? String.fromCodePoint(code) : _;
            })
            .replace(/&#(\d+);/g, (_, n) => {
                const code = Number(n);
                return Number.isFinite(code) ? String.fromCodePoint(code) : _;
            })
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&apos;|&#0*39;/g, "'")
            .replace(/&nbsp;/g, ' ');
    }
    return s;
}

function cleanUrl(url) {
    if (!url) return '';
    let u = decodeEntities(String(url).trim());
    u = u.replace(/[),.;!?]+$/g, '');
    if (!/^https?:\/\//i.test(u)) return '';
    return u;
}

export function unique(list) {
    const out = [];
    const seen = new Set();
    for (const item of list || []) {
        const s = String(item || '').trim();
        if (!s) continue;
        const key = s.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(s);
    }
    return out;
}

export function htmlToPlainAndUrls(html) {
    const unescaped = decodeEntities(html || '');
    const urls = [];
    const hrefRe = /<a[^>]*href=["']([^"']+)["'][^>]*>/gi;
    let m;
    while ((m = hrefRe.exec(unescaped))) {
        const u = cleanUrl(m[1]);
        if (u) urls.push(u);
    }
    let text = unescaped
        .replace(/<p>/gi, '\n\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/?(li|tr|h[1-6]|div|blockquote)>/gi, '\n');
    text = text.replace(/<a[^>]*href=["']([^"']+)["'][^>]*>(.*?)<\/a>/gis, (all, href, inner) => {
        const innerText = decodeEntities(String(inner || '').replace(/<[^>]+>/g, '')).trim();
        const u = cleanUrl(href);
        if (u && innerText && innerText !== u && !innerText.startsWith('http')) return `${innerText} ${u}`;
        return u || innerText;
    });
    text = decodeEntities(text.replace(/<[^>]+>/g, ''));
    text = text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const bare = text.match(URL_RE) || [];
    for (const u of bare) {
        const cleaned = cleanUrl(u);
        if (cleaned) urls.push(cleaned);
    }
    return { text, urls: unique(urls) };
}

export function extractEmails(text) {
    const found = String(text || '').match(EMAIL_RE) || [];
    return unique(found.filter((e) => !SKIP_EMAIL_RE.test(e) && !/\.(png|jpe?g|gif|webp|svg)$/i.test(e)));
}

export function extractDomain(url) {
    try {
        const u = new URL(url);
        if (!u.hostname) return '';
        return u.hostname.replace(/^www\./i, '').toLowerCase();
    } catch {
        return '';
    }
}

export function hnItemUrl(id) {
    return id ? `https://news.ycombinator.com/item?id=${id}` : '';
}

export function pickApplyUrl(urls = []) {
    const nonHn = (urls || []).filter((u) => !/news\.ycombinator\.com/i.test(u) && !SKIP_APPLY_RE.test(u));
    return nonHn.find((u) => APPLY_URL_RE.test(u)) || nonHn[0] || '';
}

export function remoteFlagFromText(text = '') {
    const t = String(text || '');
    const remote = REMOTE_HINT_RE.test(t);
    const hybrid = HYBRID_HINT_RE.test(t);
    const onsite = ONSITE_HINT_RE.test(t);
    if (hybrid || (remote && onsite)) return { remote: true, workStyle: 'hybrid' };
    if (remote) return { remote: true, workStyle: 'remote' };
    if (onsite) return { remote: false, workStyle: 'onsite' };
    return { remote: false, workStyle: 'unspecified' };
}

function locationsFromParts(parts) {
    const locations = [];
    for (const part of parts) {
        const p = String(part || '').trim();
        if (!p) continue;
        const remoteLoc = p.match(/\b(?:remote|hybrid|onsite|on-site)\b\s*[:(]\s*([^)]+?)\s*\)?$/i)
            || p.match(/^remote\s*[\/,-]\s*(.+)$/i);
        if (remoteLoc) {
            const inner = remoteLoc[1].replace(/^[:(]\s*/, '').replace(/[)]$/, '').trim();
            if (inner && !REMOTE_ONLY_RE.test(inner) && !SKIP_PIPE_RE.test(inner) && !SALARY_RE.test(inner)) {
                locations.push(inner);
            }
            continue;
        }
        if (REMOTE_ONLY_RE.test(p) || SKIP_PIPE_RE.test(p) || SALARY_RE.test(p) || REQUIREMENT_RE.test(p) || /^https?:\/\//i.test(p)) continue;
        if (/^\d+(\+|plus)?(\s*[-–]\s*\d+)?$/.test(p)) continue;
        locations.push(p);
    }
    return unique(locations);
}

export function parseHiringHeadline(firstLine = '') {
    const line = String(firstLine || '').trim();
    const parts = line.split('|').map((s) => s.trim()).filter(Boolean);
    let company = '';
    let role = '';
    let rest = [];
    if (parts.length >= 2) {
        company = parts[0];
        // Some posts put REMOTE/ONSITE in the second slot and omit a role on the first line.
        if (WORK_STYLE_PART_RE.test(parts[1]) || SKIP_PIPE_RE.test(parts[1]) || SALARY_RE.test(parts[1])) {
            role = '';
            rest = parts.slice(1);
        } else {
            role = parts[1];
            rest = parts.slice(2);
        }
    } else if (parts.length === 1) {
        const hiring = line.match(/^(.{2,80}?)\s+is hiring\s+(?:a|an|for)?\s*(.{2,120})$/i);
        if (hiring) {
            company = hiring[1].trim();
            role = hiring[2].trim();
        } else {
            company = line;
        }
    }
    company = company.replace(/\s+is hiring\s*$/i, '').trim();
    return { company, role, rest, firstLine: line };
}

export function parseJobComment(comment = {}, thread = {}) {
    const { text, urls } = htmlToPlainAndUrls(comment.text || comment.comment_text || '');
    if (!text || /^\[(deleted|dead|flagged)\]$/i.test(text)) return null;
    const firstLine = text.split(/\n+/).map((s) => s.trim()).find(Boolean) || '';
    // Top-level "UPDATE/EDIT" notes are not job posts.
    if (/^(update|edit|note|bump)\b/i.test(firstLine) && !firstLine.includes('|')) return null;
    const parsed = parseHiringHeadline(firstLine);
    const { remote, workStyle } = remoteFlagFromText(`${firstLine}\n${text}`);
    const locations = locationsFromParts(parsed.rest.length ? parsed.rest : [firstLine]);
    const emails = extractEmails(text);
    const applyUrl = pickApplyUrl(urls);
    const id = String(comment.id || comment.objectID || '');
    return {
        type: 'who_is_hiring',
        id,
        company: parsed.company,
        role: parsed.role,
        headline: parsed.firstLine,
        remote,
        workStyle,
        locations,
        applyUrl,
        urls,
        contactEmails: emails,
        author: comment.author || '',
        postedAt: comment.created_at || null,
        hnUrl: hnItemUrl(id),
        threadId: String(thread.id || comment.story_id || ''),
        threadTitle: thread.title || '',
        threadUrl: thread.hnUrl || hnItemUrl(thread.id),
        text: text.slice(0, 4000),
        points: null,
        commentCount: Array.isArray(comment.children) ? comment.children.length : null,
        productUrl: applyUrl,
        domain: extractDomain(applyUrl) || extractDomain(urls[0] || ''),
        title: parsed.role ? `${parsed.company} — ${parsed.role}` : (parsed.company || parsed.firstLine),
        source: SOURCE_ID,
    };
}

export function normalizeShowHn(hit = {}) {
    const id = String(hit.objectID || hit.id || hit.story_id || '');
    const productUrl = cleanUrl(hit.url || '') || '';
    const title = String(hit.title || '').trim();
    const { text } = htmlToPlainAndUrls(hit.story_text || hit.storyText || '');
    return {
        type: 'show_hn',
        id,
        title,
        author: hit.author || '',
        points: Number.isFinite(Number(hit.points)) ? Number(hit.points) : 0,
        commentCount: Number.isFinite(Number(hit.num_comments)) ? Number(hit.num_comments) : 0,
        productUrl,
        domain: extractDomain(productUrl),
        hnUrl: hnItemUrl(id),
        createdAt: hit.created_at || null,
        postedAt: hit.created_at || null,
        storyText: text.slice(0, 2000),
        company: '',
        role: '',
        headline: title,
        remote: false,
        workStyle: '',
        locations: [],
        applyUrl: productUrl,
        urls: productUrl ? [productUrl] : [],
        contactEmails: extractEmails(text),
        threadId: id,
        threadTitle: title,
        threadUrl: hnItemUrl(id),
        text: text.slice(0, 2000),
        source: SOURCE_ID,
    };
}

export function normalizeJobs(comments = [], thread = {}) {
    const out = [];
    for (const c of comments || []) {
        const rec = parseJobComment(c, thread);
        if (rec) out.push(rec);
    }
    return out;
}

export function normalizeShowMany(hits = []) {
    const out = [];
    const seen = new Set();
    for (const h of hits || []) {
        const rec = normalizeShowHn(h);
        if (!rec.id || seen.has(rec.id)) continue;
        seen.add(rec.id);
        out.push(rec);
    }
    return out;
}
