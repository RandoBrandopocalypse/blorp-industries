import { classifyCategories, publisherOf } from './classify.js';

const OFFICIAL_META = 'io.modelcontextprotocol.registry/official';
export const SOURCE_ID = 'official-registry';
export const REGISTRY_API = 'https://registry.modelcontextprotocol.io';

export function encodeServerName(name) {
    return encodeURIComponent(String(name || ''));
}

export function registryApiUrl(name, version) {
    if (!name) return `${REGISTRY_API}/v0/servers`;
    const base = `${REGISTRY_API}/v0/servers/${encodeServerName(name)}`;
    return version ? `${base}/versions/${encodeURIComponent(version)}` : `${base}/versions`;
}

function packSummary(p = {}) {
    return {
        registryType: p.registryType || '',
        identifier: p.identifier || '',
        version: p.version || '',
        transportType: p.transport?.type || '',
        runtimeHint: p.runtimeHint || '',
        registryBaseUrl: p.registryBaseUrl || '',
    };
}

export function installHint({ remotes = [], packages = [] } = {}) {
    const hints = [];
    for (const r of remotes) {
        if (r?.url) hints.push(`${r.type || 'remote'}: ${r.url}`);
    }
    for (const p of packages) {
        const id = p.identifier;
        if (!id) continue;
        const typ = (p.registryType || '').toLowerCase();
        const runtime = (p.runtimeHint || '').toLowerCase();
        if (typ === 'npm' || runtime === 'npx') hints.push(`npx -y ${id}`);
        else if (typ === 'pypi' || runtime === 'uvx' || runtime === 'uv') hints.push(`${p.runtimeHint || 'uvx'} ${id}`);
        else if (typ === 'oci' || typ === 'docker' || runtime === 'docker') hints.push(`docker run ${id}`);
        else hints.push(`${p.registryType || 'pkg'}:${id}${p.version ? `@${p.version}` : ''}`);
    }
    return hints.join(' | ');
}

export function unique(list) {
    return [...new Set((list || []).filter(Boolean))];
}

export function normalizeRecord(raw, { nowIso } = {}) {
    const server = raw?.server || raw || {};
    const meta = raw?._meta?.[OFFICIAL_META] || raw?._meta || {};
    const name = String(server.name || '').trim();
    const version = String(server.version || '').trim();
    const remotes = Array.isArray(server.remotes) ? server.remotes.filter((r) => r && (r.url || r.type)) : [];
    const packages = Array.isArray(server.packages) ? server.packages.filter(Boolean) : [];
    const transports = unique([
        ...remotes.map((r) => r.type),
        ...packages.map((p) => p.transport?.type),
    ]);
    const repo = server.repository || {};
    const publisher = publisherOf(name);
    const title = server.title || name;
    const description = server.description || '';
    const rec = {
        serverKey: name ? `${SOURCE_ID}:${name}` : '',
        name,
        title,
        description,
        version,
        publisher,
        status: meta.status || 'active',
        isLatest: meta.isLatest !== false,
        publishedAt: meta.publishedAt || null,
        updatedAt: meta.updatedAt || meta.publishedAt || null,
        statusChangedAt: meta.statusChangedAt || null,
        websiteUrl: server.websiteUrl || '',
        repositoryUrl: repo.url || '',
        repositorySource: repo.source || '',
        repositorySubfolder: repo.subfolder || '',
        registryUrl: registryApiUrl(name, version),
        isRemote: remotes.length > 0,
        isPackage: packages.length > 0,
        transports,
        remoteUrls: remotes.map((r) => r.url).filter(Boolean),
        packages: packages.map(packSummary),
        installHint: installHint({ remotes, packages }),
        icons: Array.isArray(server.icons) ? server.icons : [],
        source: SOURCE_ID,
    };
    rec.categories = classifyCategories(rec);
    if (nowIso && !rec.updatedAt) rec.updatedAt = nowIso;
    return rec;
}

export function normalizeMany(raws, opts) {
    const out = [];
    const seen = new Set();
    for (const raw of raws || []) {
        const rec = normalizeRecord(raw, opts);
        if (!rec.name || !rec.serverKey) continue;
        if (seen.has(rec.serverKey)) continue;
        seen.add(rec.serverKey);
        out.push(rec);
    }
    return out;
}
