export const SOURCE_IDS = { npm: 'npm', pypi: 'pypi', crates: 'crates' };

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
            .replace(/&apos;/g, "'")
            .replace(/&nbsp;/g, ' ');
    }
    return s;
}

export function rfc822ToIso(value) {
    const s = String(value || '').trim();
    if (!s) return null;
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? s : d.toISOString();
}

export function parsePypiTitle(title) {
    const raw = decodeEntities(String(title || '')).trim();
    const m = raw.match(/^(.*)\s+(\S+)$/);
    if (m) return { name: m[1].trim(), version: m[2].trim() };
    return { name: raw, version: '' };
}

export function normalizeNpm(obj = {}, { watched = false } = {}) {
    const pkg = obj.package || obj;
    const name = String(pkg.name || '').trim();
    if (!name) return null;
    const links = pkg.links || {};
    return {
        ecosystem: 'npm',
        name,
        version: String(pkg.version || pkg['dist-tags']?.latest || '').trim(),
        description: String(pkg.description || '').trim(),
        publishedAt: pkg.date || pkg.time?.modified || pkg.time?.created || null,
        homepageUrl: links.homepage || pkg.homepage || '',
        repositoryUrl: links.repository || pkg.repository?.url || '',
        packageUrl: links.npm || `https://www.npmjs.com/package/${name}`,
        license: pkg.license || '',
        watched,
        source: SOURCE_IDS.npm,
    };
}

export function normalizeNpmRegistryJson(json = {}, { watched = true } = {}) {
    const name = String(json.name || json._id || '').trim();
    if (!name) return null;
    const latest = json['dist-tags']?.latest || '';
    const version = String(latest || Object.keys(json.versions || {}).pop() || '').trim();
    const ver = (json.versions || {})[version] || {};
    const repo = ver.repository?.url || json.repository?.url || '';
    return {
        ecosystem: 'npm',
        name,
        version,
        description: String(ver.description || json.description || '').trim(),
        publishedAt: json.time?.[version] || json.time?.modified || null,
        homepageUrl: ver.homepage || json.homepage || '',
        repositoryUrl: repo.replace(/^git\+/, '').replace(/\.git$/, ''),
        packageUrl: `https://www.npmjs.com/package/${name}`,
        license: ver.license || json.license || '',
        watched,
        source: SOURCE_IDS.npm,
    };
}

export function normalizePypiRssItem(item = {}, { watched = false } = {}) {
    const parsed = parsePypiTitle(item.title);
    if (!parsed.name) return null;
    const link = String(item.link || '').trim();
    return {
        ecosystem: 'pypi',
        name: parsed.name,
        version: parsed.version,
        description: decodeEntities(String(item.description || '')).trim(),
        publishedAt: rfc822ToIso(item.pubDate),
        homepageUrl: link,
        repositoryUrl: '',
        packageUrl: link || `https://pypi.org/project/${parsed.name}/`,
        license: '',
        watched,
        source: SOURCE_IDS.pypi,
    };
}

export function normalizePypiJson(json = {}, { watched = true } = {}) {
    const info = json.info || {};
    const name = String(info.name || '').trim();
    if (!name) return null;
    const version = String(info.version || '').trim();
    const urls = Array.isArray(json.urls) ? json.urls : [];
    const uploaded = urls.map((u) => u.upload_time_iso_8601 || u.upload_time).filter(Boolean).sort().pop() || null;
    const projectUrls = info.project_urls || {};
    const homepage = info.home_page || projectUrls.Homepage || projectUrls.Home || info.project_url || '';
    const repo = projectUrls.Source || projectUrls.Repository || projectUrls.Code || '';
    return {
        ecosystem: 'pypi',
        name,
        version,
        description: String(info.summary || '').trim(),
        publishedAt: uploaded,
        homepageUrl: homepage || `https://pypi.org/project/${name}/`,
        repositoryUrl: repo,
        packageUrl: info.package_url || info.project_url || `https://pypi.org/project/${name}/`,
        license: info.license || info.license_expression || '',
        watched,
        source: SOURCE_IDS.pypi,
    };
}

export function normalizeCrate(crate = {}, { watched = false } = {}) {
    const name = String(crate.name || crate.id || '').trim();
    if (!name) return null;
    const version = String(crate.newest_version || crate.max_stable_version || crate.max_version || crate.default_version || '').trim();
    return {
        ecosystem: 'crates',
        name,
        version,
        description: String(crate.description || '').trim(),
        publishedAt: crate.updated_at || crate.created_at || null,
        homepageUrl: crate.homepage || crate.documentation || '',
        repositoryUrl: crate.repository || '',
        packageUrl: `https://crates.io/crates/${name}`,
        license: crate.license || '',
        watched,
        source: SOURCE_IDS.crates,
    };
}

export function normalizeCrateLookup(json = {}, { watched = true } = {}) {
    const crate = json.crate || json;
    const versions = Array.isArray(json.versions) ? json.versions : [];
    const rec = normalizeCrate(crate, { watched });
    if (!rec) return null;
    const newest = versions[0] || null;
    if (newest?.num && !rec.version) rec.version = String(newest.num);
    if (newest?.created_at) rec.publishedAt = newest.created_at;
    if (newest?.license) rec.license = newest.license;
    return rec;
}

export function normalizeMany({ npm = [], pypi = [], crates = [], watch = { npm: [], pypi: [], crates: [] } } = {}) {
    const out = [];
    const seen = new Set();
    const push = (rec) => {
        if (!rec || !rec.name) return;
        const key = `${rec.ecosystem}:${rec.name.toLowerCase()}:${rec.version}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push(rec);
    };
    for (const w of watch.npm || []) push(normalizeNpmRegistryJson(w.json, { watched: true }));
    for (const w of watch.pypi || []) push(normalizePypiJson(w.json, { watched: true }));
    for (const w of watch.crates || []) push(normalizeCrateLookup(w.json, { watched: true }));
    for (const o of npm || []) push(normalizeNpm(o));
    for (const i of pypi || []) push(normalizePypiRssItem(i));
    for (const c of crates || []) push(normalizeCrate(c));
    return out;
}
