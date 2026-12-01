export const SOURCE_ID = 'openalex';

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

export function openAlexId(urlOrId) {
    const s = String(urlOrId || '').trim();
    const m = s.match(/\/([A-Z]\d+)\/?$/i);
    return m ? m[1] : s.replace(/^https?:\/\/openalex\.org\//i, '');
}

export function doiOf(work = {}) {
    const raw = work.doi || work.ids?.doi || '';
    const s = String(raw || '').trim();
    if (!s) return '';
    return s.replace(/^https?:\/\/doi\.org\//i, '');
}

export function doiUrl(doi) {
    const d = String(doi || '').trim();
    if (!d) return '';
    return d.startsWith('http') ? d : `https://doi.org/${d.replace(/^https?:\/\/doi\.org\//i, '')}`;
}

export function normalizeWork(raw = {}) {
    const id = raw.id || '';
    const authorships = Array.isArray(raw.authorships) ? raw.authorships : [];
    const authors = unique(authorships.map((a) => a?.author?.display_name || a?.raw_author_name || '').filter(Boolean));
    const countries = unique(authorships.flatMap((a) => a?.countries || []));
    const oa = raw.open_access || {};
    const funders = unique((raw.funders || []).map((f) => f?.display_name || '').filter(Boolean));
    const funderIds = unique((raw.funders || []).map((f) => f?.id || '').filter(Boolean));
    const doi = doiOf(raw);
    const title = String(raw.display_name || raw.title || '').trim();
    return {
        entity: 'works',
        id: openAlexId(id),
        title,
        name: title,
        doi,
        doiUrl: doiUrl(doi),
        publicationYear: raw.publication_year ?? null,
        publicationDate: raw.publication_date || null,
        citedByCount: Number.isFinite(Number(raw.cited_by_count)) ? Number(raw.cited_by_count) : 0,
        type: raw.type || '',
        authors,
        countries,
        isOpenAccess: Boolean(oa.is_oa),
        openAccessUrl: oa.oa_url || '',
        funders,
        funderIds,
        grants: funders,
        language: raw.language || '',
        openAlexUrl: id || (openAlexId(id) ? `https://openalex.org/${openAlexId(id)}` : ''),
        source: SOURCE_ID,
    };
}

export function normalizeFunder(raw = {}) {
    const id = raw.id || '';
    const name = String(raw.display_name || '').trim();
    return {
        entity: 'funders',
        id: openAlexId(id),
        title: name,
        name,
        doi: (raw.ids?.doi || '').replace(/^https?:\/\/doi\.org\//i, ''),
        doiUrl: raw.ids?.doi || '',
        publicationYear: null,
        publicationDate: raw.created_date || null,
        citedByCount: Number.isFinite(Number(raw.cited_by_count)) ? Number(raw.cited_by_count) : 0,
        worksCount: Number.isFinite(Number(raw.works_count)) ? Number(raw.works_count) : 0,
        type: 'funder',
        authors: [],
        countries: raw.country_code ? [raw.country_code] : [],
        country: raw.country_code || '',
        isOpenAccess: false,
        openAccessUrl: raw.homepage_url || '',
        funders: [name].filter(Boolean),
        funderIds: id ? [id] : [],
        grants: [],
        homepageUrl: raw.homepage_url || '',
        ror: raw.ids?.ror || '',
        description: String(raw.description || '').trim(),
        language: '',
        openAlexUrl: id || (openAlexId(id) ? `https://openalex.org/${openAlexId(id)}` : ''),
        source: SOURCE_ID,
    };
}

export function normalizeMany(results, entity = 'works') {
    const out = [];
    const seen = new Set();
    const fn = entity === 'funders' ? normalizeFunder : normalizeWork;
    for (const raw of results || []) {
        const rec = fn(raw);
        const key = rec.id || rec.doi || rec.name;
        if (!key || seen.has(key)) continue;
        if (!rec.title && !rec.name) continue;
        seen.add(key);
        out.push(rec);
    }
    return out;
}
