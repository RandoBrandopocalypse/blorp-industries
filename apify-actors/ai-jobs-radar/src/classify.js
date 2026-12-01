// Pure classifiers for AI Jobs Radar v2 (unit-tested in test/unit.test.js).
// Deterministic regex rules, tuned offline against hand-labeled samples; never an LLM at run time.

const lc = (s) => String(s || '').toLowerCase();

// ---- Optional user exclusion list (input: excludeCompanies, default empty) ----
const lcTerms = (terms) => (Array.isArray(terms) ? terms : []).map((t) => String(t || '').trim().toLowerCase()).filter(Boolean);
export function isExcludedBoard(slug, name = '', terms = []) {
    const t = lcTerms(terms);
    if (!t.length) return false;
    const hay = `${String(slug || '')} ${String(name || '')}`.toLowerCase();
    return t.some((x) => hay.includes(x));
}
export function isExcludedJob(job, terms = []) {
    const t = lcTerms(terms);
    if (!t.length) return false;
    const hay = `${String(job.company || '')} ${String(job.boardSlug || '')}`.toLowerCase();
    return t.some((x) => hay.includes(x));
}

// ---- Role categories (multi-label, title + department/team) ----
export const ROLE_CATEGORIES = ['AI/ML', 'Safety/Eval', 'Agent/Prompt Ops', 'Deployment/Solutions', 'Data/Training Ops', 'Engineering', 'Operations'];
const ROLE_RULES = {
    'AI/ML': /\b(machine learning|ml|ai|artificial intelligence|deep learning|llms?|nlp|computer vision|perception|research (scientist|engineer)|applied scientist|ai researcher|member of technical staff|pre-?training|post-?training|fine-?tuning|inference|reinforcement learning|rl|genai|generative|foundation models?|multimodal|speech recognition|recommendation|data scientist|data science|mlops|capabilities researcher|reasoning)\b/,
    'Safety/Eval': /\b(safety|alignment|red[- ]?team(ing|er)?|evals?|evaluations?|trust (and|&) safety|responsible ai|interpretability|integrity|abuse|model behavior|policy (analyst|specialist|manager)|risk analyst|ai governance)\b/,
    'Agent/Prompt Ops': /\b(prompt|agents?|agentic|conversation(al)? design(er)?|chatbot|ai operations|ai ops|ai specialist|ai automation|automation specialist|workflow automation|ai product specialist|ai enablement)\b/,
    'Deployment/Solutions': /\b(forward[- ]deployed|solutions? (engineer|architect|consultant|lead)|deployment|implementation|customer engineer|sales engineer|technical account|field engineer|onboarding|customer success engineer|professional services|integration engineer|technical consultant|ai deployment)\b/,
    'Data/Training Ops': /\b(data annotat(ion|or)|annotat(ion|or)|label(l)?ing|labeler|ai tutor|ai trainer|human data|data operations|data quality|rlhf|data specialist|data collection|training data|data curation|expert (reviewer|contributor)|ai rater|rater)\b/,
    'Engineering': /\b(engineer(ing)?|developer|sre|devops|software|infrastructure|platform|backend|back-end|frontend|front-end|full[- ]?stack|firmware|hardware|architect|programmer|security engineer|tech lead|test automation|android|ios)\b/,
    'Operations': /\b(operations|ops|program manager|project manager|supply chain|logistics|quality|manufacturing|procurement|planner|supervisor|production|facilities|technician|business operations|workforce|fulfillment|warehouse|supplier|sourcing|buyer|materials)\b/,
};
// Titles that look like a category by keyword but are not that job (tuned on a live sample, Nov 25, 2026).
const NOT_AI_SAFETY = /\b(ehs|environmental|health\s*(&|and)\s*safety|occupational|fire|life safety|flight safety|vehicle safety|functional safety|product safety|launch safety|range safety|construction|safety (technician|coordinator|officer|inspector))\b/;
const NOT_OPS = /\b(recruit(er|ing)|sourcer|talent|marketing|account executive|sales director|counsel|legal|designer|writer)\b/;
const NOT_ENG = /\b(developer (advocate|advocacy|relations|marketing)|devrel|recruit(er|ing)|sourcer|sales|account executive|marketing)\b/;
export function classifyRoles(job) {
    const title = lc(job.title);
    const out = [];
    for (const cat of ROLE_CATEGORIES) {
        // Categories read the TITLE only: departments like "People Operations" or "AI Platform"
        // otherwise tag every job in them.
        if (!ROLE_RULES[cat].test(title)) continue;
        if (cat === 'Safety/Eval' && NOT_AI_SAFETY.test(title)) continue;
        if (cat === 'Operations' && NOT_OPS.test(title)) continue;
        if (cat === 'Engineering' && NOT_ENG.test(title)) continue;
        out.push(cat);
    }
    // Data/Training Ops titles like "AI Tutor" also match AI/ML on the word "ai"; keep both (both are true).
    return out;
}

// ---- Remote-US ----
const US_STATES = 'alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming';
const US_WORDS_RE = new RegExp(`\\b(usa|u\\.s\\.a?\\.?|united states|america|americas|north america|nationwide|${US_STATES})\\b`, 'i');
// Upper-case state/country codes only (case-sensitive), so words like "in"/"or"/"me" never count.
const US_ABBR_RE = /\b(US|USA|AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/;
// Unambiguous upper-case country codes (not US state codes like IN/DE/CA).
const NON_US_CODES_RE = /\b(CAN|UK|GB|GBR|DEU|FRA|IND|ESP|NLD|POL|IRL|AUS|NZL|BRA|MEX|JPN|SGP|ISR|EU|EMEA|APAC|LATAM)\b/;
const GLOBAL_RE = /\b(anywhere|worldwide|global|international|remote)\b/i;
const NON_US_RE = /\b(canada|uk|united kingdom|england|london|ireland|dublin|germany|berlin|munich|france|paris|spain|madrid|barcelona|portugal|lisbon|netherlands|amsterdam|poland|warsaw|switzerland|zurich|sweden|stockholm|denmark|norway|finland|europe|emea|eu|apac|asia|india|bangalore|bengaluru|hyderabad|pune|singapore|japan|tokyo|korea|seoul|china|australia|sydney|melbourne|new zealand|brazil|mexico|argentina|colombia|latam|israel|tel aviv|uae|dubai|toronto|vancouver|montreal|philippines|vietnam|indonesia|nigeria|kenya|south africa|romania|ukraine|serbia|czech|hungary|italy|milan|greece|turkey|egypt|pakistan|taiwan|hong kong)\b/i;
export function isRemoteUS(job) {
    if (!job.isRemote) return false;
    const locs = [job.location, ...(job.allLocations || [])].filter(Boolean);
    const remoteLocs = locs.filter((l) => /remote/i.test(l));
    const check = remoteLocs.length ? remoteLocs : locs;
    if (!check.length) return true; // remote with no location text: assume open (INFERRED)
    return check.some((l) => {
        if (US_WORDS_RE.test(l)) return true;
        if (NON_US_RE.test(l) || NON_US_CODES_RE.test(l)) return false;
        if (US_ABBR_RE.test(l)) return true;
        return GLOBAL_RE.test(l);
    });
}

// ---- Salary parser (USD only), annualized ----
const PERIOD_MULT = { hour: 2080, year: 1, month: 12, week: 52, day: 260 };
function toNum(raw, k) {
    const n = parseFloat(String(raw).replace(/,/g, ''));
    if (!Number.isFinite(n)) return null;
    return /k/i.test(k || '') ? n * 1000 : n;
}
function periodOf(ctx) {
    if (/(per|an|\/|a)\s*(hour|hr)\b|hourly|\/\s*h\b/i.test(ctx)) return 'hour';
    if (/(per|\/|a)\s*(year|yr|annum)\b|annual(ly)?|yearly/i.test(ctx)) return 'year';
    if (/(per|\/|a)\s*(month|mo)\b|monthly/i.test(ctx)) return 'month';
    if (/(per|\/|a)\s*(week|wk)\b|weekly/i.test(ctx)) return 'week';
    if (/(per|\/|a)\s*day\b|daily rate/i.test(ctx)) return 'day';
    return null;
}
// The words right after the figures win; the rest of the line is only a fallback.
function detectPeriodNear(near, line, lo) {
    if (lo >= 20000) return 'year'; // $20k+ figures are annual in practice, whatever words sit nearby
    const p = periodOf(near);
    if (p) return p; // nobody posts $20k+ per hour/week/month ranges here; it's annual
    return periodOf(line) || (lo >= 300 ? 'year' : 'hour');
}
function detectPeriod(ctx, lo) {
    if (/(per|an|\/|a)\s*(hour|hr)\b|hourly|\/\s*h\b/i.test(ctx)) return 'hour';
    if (/(per|\/|a)\s*(month|mo)\b|monthly/i.test(ctx)) return 'month';
    if (/(per|\/|a)\s*(week|wk)\b|weekly/i.test(ctx)) return 'week';
    if (/(per|\/|a)\s*day\b|daily rate/i.test(ctx)) return 'day';
    if (/(per|\/|a)\s*(year|yr|annum)\b|annual|yearly|salary|base/i.test(ctx)) return 'year';
    return lo < 300 ? 'hour' : 'year';
}
const RANGE_RE = /(?:US\$|USD\s*\$?|\$)\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*([kK])?\s*(?:-|–|—|to)\s*(?:US\$|USD\s*\$?|\$)?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*([kK])?(?:\s*(?:USD|usd))?([^\n.;]{0,40})/;
const SINGLE_RE = /(?:US\$|USD\s*\$?|\$)\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*([kK])?\s*(?:USD)?\s*((?:per|an|a|\/)\s*(?:hour|hr|year|yr|annum|month))/i;
export function parseSalary(compensation, description = '') {
    const sources = [String(compensation || ''), String(description || '')];
    for (const [i, text] of sources.entries()) {
        if (!text) continue;
        // In descriptions, only trust $ figures near pay words to avoid "raised $100M" etc.
        const candidates = i === 0 ? [text] : (text.match(/[^\n]{0,160}(salary|compensation|pay range|pay rate|base pay|hourly|per hour|ote|wage|annual)[^\n]{0,200}/gi) || []);
        for (const c of candidates) {
            const m = c.match(RANGE_RE);
            if (m) {
                let lo = toNum(m[1], m[2] || m[4]);
                let hi = toNum(m[3], m[4]);
                if (lo == null || hi == null) continue;
                if (lo > hi) [lo, hi] = [hi, lo];
                if (hi >= 1e7 || lo <= 0) continue; // funding amounts, junk
                // "$200 - $240" with no unit and no period: real postings mean $200K-$240K/yr (e.g. OpenRouter on Ashby).
                if (!m[2] && !m[4] && lo >= 100 && hi < 1000 && !periodOf(m[5] || '') && !periodOf(c)) { lo *= 1000; hi *= 1000; }
                const period = detectPeriodNear(m[5] || '', c, lo);
                const mult = PERIOD_MULT[period];
                const min = Math.round(lo * mult); const max = Math.round(hi * mult);
                if (min < 10000 || max > 2_000_000) continue;
                return { salaryMinUsd: min, salaryMaxUsd: max, salaryPeriod: period, salaryText: m[0].trim().slice(0, 80) };
            }
            const s = c.match(SINGLE_RE);
            if (s) {
                const v = toNum(s[1], s[2]);
                const period = detectPeriod(s[3], v);
                const annual = Math.round(v * PERIOD_MULT[period]);
                if (annual < 10000 || annual > 2_000_000) continue;
                return { salaryMinUsd: annual, salaryMaxUsd: annual, salaryPeriod: period, salaryText: s[0].trim().slice(0, 80) };
            }
        }
    }
    return { salaryMinUsd: null, salaryMaxUsd: null, salaryPeriod: null, salaryText: '' };
}

// Enrich a raw job with every derived field (deterministic, no network).
export function enrich(job) {
    return { ...job, roleCategories: classifyRoles(job), isRemoteUS: isRemoteUS(job), ...parseSalary(job.compensation, job.description) };
}
