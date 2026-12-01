import { normalizeTypeCodes } from './normalize.js';

export const AGENCY_ALIASES = {
    epa: ['environmental-protection-agency', 'environmental protection agency'],
    fda: ['food-and-drug-administration', 'food and drug administration'],
    sec: ['securities-and-exchange-commission', 'securities and exchange commission'],
    dod: ['defense-department', 'department of defense'],
    doe: ['energy-department', 'department of energy'],
    doj: ['justice-department', 'department of justice'],
    dol: ['labor-department', 'department of labor'],
    dot: ['transportation-department', 'department of transportation'],
    hhs: ['health-and-human-services-department', 'health and human services'],
    dhs: ['homeland-security-department', 'homeland security'],
    usda: ['agriculture-department', 'department of agriculture'],
    fcc: ['federal-communications-commission', 'federal communications commission'],
    ftc: ['federal-trade-commission', 'federal trade commission'],
    cftc: ['commodity-futures-trading-commission'],
    nhtsa: ['national-highway-traffic-safety-administration'],
    nasa: ['national-aeronautics-and-space-administration'],
    irs: ['internal-revenue-service'],
    cms: ['centers-for-medicare-and-medicaid-services'],
};

function haystack(doc) {
    return [
        doc.documentNumber,
        doc.title,
        doc.type,
        doc.typeCode,
        doc.abstract,
        doc.citation,
        doc.action,
        doc.subtype,
        ...(doc.agencies || []),
        ...(doc.agencySlugs || []),
    ].join(' ').toLowerCase();
}

export function agencyMatches(doc, agency) {
    const want = String(agency || '').trim().toLowerCase();
    if (!want) return true;
    const names = (doc.agencies || []).map((s) => String(s).toLowerCase());
    const slugs = (doc.agencySlugs || []).map((s) => String(s).toLowerCase());
    const aliases = AGENCY_ALIASES[want] || [];
    const needles = [want, ...aliases];
    const tokens = [
        ...slugs,
        ...names,
        ...slugs.flatMap((s) => s.split('-')),
        ...names.flatMap((s) => s.split(/[^a-z0-9]+/)),
    ];
    if (needles.some((n) => tokens.includes(n) || slugs.includes(n) || names.includes(n))) return true;
    // Longer needles may be substrings ("environmental protection"); short ones must not
    // match inside words like "department" (which contains "epa").
    const long = needles.filter((n) => n.length >= 5);
    return long.some((n) => slugs.some((s) => s.includes(n)) || names.some((s) => s.includes(n)));
}

export function matchesFilters(doc, {
    keyword = '',
    documentTypes = [],
    agency = '',
    significantOnly = false,
} = {}) {
    if (!doc) return false;
    if (significantOnly && !doc.significant) return false;
    const codes = normalizeTypeCodes(documentTypes);
    if (codes.length && !codes.includes(doc.typeCode)) return false;
    if (!agencyMatches(doc, agency)) return false;
    const kw = String(keyword || '').trim().toLowerCase();
    if (kw && !haystack(doc).includes(kw)) return false;
    return true;
}

export function applyFilters(docs, filters = {}, { maxResults = 50 } = {}) {
    const matched = (docs || []).filter((d) => matchesFilters(d, filters));
    const cap = Math.max(1, Math.min(1000, Number(maxResults) || 50));
    return {
        matched: matched.length,
        truncated: matched.length > cap,
        documents: matched.slice(0, cap),
    };
}
