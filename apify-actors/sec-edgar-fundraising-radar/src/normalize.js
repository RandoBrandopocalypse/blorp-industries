export const SOURCE_ID = 'sec-edgar';

export function decodeEntities(input) {
    let s = String(input ?? '');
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

export function stripHtml(input) {
    return decodeEntities(String(input || ''))
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
}

export function padCik(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (!digits) return '';
    return digits.padStart(10, '0');
}

export function parseTitle(title) {
    const raw = decodeEntities(String(title || '')).trim();
    // e.g. "D/A - ValueAct Japan International II, L.P. (0001951587) (Filer)"
    const m = raw.match(/^(.+?)\s+-\s+(.+?)\s+\((\d{5,10})\)\s*(?:\(([^)]+)\))?\s*$/);
    if (m) {
        return {
            formType: m[1].trim(),
            companyName: m[2].trim(),
            cik: padCik(m[3]),
            filerRole: (m[4] || '').trim(),
        };
    }
    return { formType: '', companyName: raw, cik: '', filerRole: '' };
}

export function parseAccession(id, summary) {
    const fromId = String(id || '').match(/(\d{10}-\d{2}-\d{6})/);
    if (fromId) return fromId[1];
    const fromSummary = String(summary || '').match(/AccNo:\s*(\d{10}-\d{2}-\d{6})/i);
    return fromSummary ? fromSummary[1] : '';
}

export function parseFiledDate(summary, updated) {
    const m = String(summary || '').match(/Filed:\s*(\d{4}-\d{2}-\d{2})/i);
    if (m) return m[1];
    const iso = String(updated || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso.slice(0, 10);
    return iso || null;
}

export function parseItems(summary) {
    const text = stripHtml(summary);
    const items = [];
    const re = /Item\s+([0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)\s*:?\s*([^\n]*)/gi;
    let m;
    while ((m = re.exec(text))) {
        items.push({
            code: m[1],
            label: (m[2] || '').trim(),
        });
    }
    return items;
}

export function filingUrl({ href, cik, accession } = {}) {
    if (href) {
        try {
            return new URL(href, 'https://www.sec.gov').toString();
        } catch { /* fall through */ }
    }
    const cikRaw = String(cik || '').replace(/^0+/, '') || '';
    const acc = String(accession || '').replace(/-/g, '');
    if (cikRaw && acc && accession) {
        return `https://www.sec.gov/Archives/edgar/data/${cikRaw}/${acc}/${accession}-index.htm`;
    }
    return '';
}

export function companyUrl(cik) {
    const padded = padCik(cik);
    return padded
        ? `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${padded}&owner=include&count=40`
        : '';
}

export function modeOfForm(formType) {
    const t = String(formType || '').toUpperCase();
    if (t === 'D' || t.startsWith('D/')) return 'form_d';
    if (t === '8-K' || t.startsWith('8-K')) return '8k';
    return 'other';
}

export function normalizeFiling(entry = {}, { modeHint = '' } = {}) {
    const title = decodeEntities(entry.title || '');
    const summaryHtml = entry.summary || '';
    const summary = stripHtml(summaryHtml);
    const parsed = parseTitle(title);
    const formType = entry.formType || parsed.formType;
    const cik = parsed.cik;
    const accessionNumber = parseAccession(entry.id, summary);
    const filedAt = parseFiledDate(summary, entry.updated);
    const items = parseItems(summaryHtml);
    const href = filingUrl({ href: entry.href, cik, accession: accessionNumber });
    return {
        type: modeOfForm(formType) || modeHint || 'other',
        companyName: parsed.companyName,
        cik,
        formType,
        filerRole: parsed.filerRole,
        filedAt,
        updatedAt: entry.updated || null,
        accessionNumber,
        filingUrl: href,
        companyUrl: companyUrl(cik),
        summary,
        items: items.map((i) => (i.label ? `Item ${i.code}: ${i.label}` : `Item ${i.code}`)),
        itemCodes: items.map((i) => i.code),
        title,
        source: SOURCE_ID,
    };
}

export function normalizeMany(entries, opts) {
    const out = [];
    const seen = new Set();
    for (const entry of entries || []) {
        const rec = normalizeFiling(entry, opts);
        const key = rec.accessionNumber || rec.filingUrl || `${rec.cik}:${rec.title}`;
        if (!key || seen.has(key)) continue;
        if (!rec.companyName && !rec.accessionNumber) continue;
        seen.add(key);
        out.push(rec);
    }
    return out;
}
