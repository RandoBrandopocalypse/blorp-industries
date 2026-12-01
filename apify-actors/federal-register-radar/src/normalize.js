export const SOURCE_ID = 'federal-register';

export const TYPE_TO_CODE = {
    'Rule': 'RULE',
    'Proposed Rule': 'PRORULE',
    'Notice': 'NOTICE',
    'Presidential Document': 'PRESDOCU',
};

export const CODE_TO_TYPE = {
    RULE: 'Rule',
    PRORULE: 'Proposed Rule',
    NOTICE: 'Notice',
    PRESDOCU: 'Presidential Document',
};

export function normalizeTypeCode(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const upper = raw.toUpperCase().replace(/[\s-]+/g, '');
    if (CODE_TO_TYPE[raw.toUpperCase()]) return raw.toUpperCase();
    if (upper === 'RULE' || upper === 'RULES') return 'RULE';
    if (upper === 'PRORULE' || upper === 'PROPOSEDRULE' || upper === 'PROPOSEDRULES') return 'PRORULE';
    if (upper === 'NOTICE' || upper === 'NOTICES') return 'NOTICE';
    if (upper === 'PRESDOCU' || upper === 'PRESIDENTIALDOCUMENT' || upper === 'PRESIDENTIALDOCUMENTS') return 'PRESDOCU';
    if (TYPE_TO_CODE[raw]) return TYPE_TO_CODE[raw];
    return '';
}

export function normalizeTypeCodes(values) {
    const list = Array.isArray(values) ? values : (values ? [values] : []);
    const out = [];
    const seen = new Set();
    for (const v of list) {
        const code = normalizeTypeCode(v);
        if (!code || seen.has(code)) continue;
        seen.add(code);
        out.push(code);
    }
    return out;
}

function unique(list) {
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

export function agencyNamesOf(raw = {}) {
    if (Array.isArray(raw.agency_names) && raw.agency_names.length) return unique(raw.agency_names);
    const agencies = Array.isArray(raw.agencies) ? raw.agencies : [];
    return unique(agencies.map((a) => a?.name || a?.raw_name || '').filter(Boolean));
}

export function agencySlugsOf(raw = {}) {
    const agencies = Array.isArray(raw.agencies) ? raw.agencies : [];
    return unique(agencies.map((a) => a?.slug || '').filter(Boolean));
}

export function normalizeDocument(raw = {}) {
    const documentNumber = String(raw.document_number || raw.documentNumber || '').trim();
    const type = String(raw.type || '').trim();
    return {
        documentNumber,
        title: String(raw.title || '').trim(),
        type,
        typeCode: TYPE_TO_CODE[type] || normalizeTypeCode(type) || '',
        agencies: agencyNamesOf(raw),
        agencySlugs: agencySlugsOf(raw),
        publicationDate: raw.publication_date || raw.publicationDate || null,
        abstract: raw.abstract ? String(raw.abstract).trim() : '',
        significant: raw.significant === true || raw.significant === 'true' || raw.significant === 1,
        pdfUrl: raw.pdf_url || raw.pdfUrl || '',
        htmlUrl: raw.html_url || raw.htmlUrl || '',
        citation: raw.citation || '',
        action: raw.action || '',
        subtype: raw.subtype || '',
        source: SOURCE_ID,
    };
}

export function normalizeMany(raws) {
    const out = [];
    const seen = new Set();
    for (const raw of raws || []) {
        const rec = normalizeDocument(raw);
        if (!rec.documentNumber && !rec.title) continue;
        const key = rec.documentNumber || rec.htmlUrl || rec.title;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(rec);
    }
    return out;
}
