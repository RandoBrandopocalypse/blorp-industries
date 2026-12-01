import assert from 'node:assert/strict';
import http from 'node:http';
import {
    providerFromId, perTokenToPer1M, toNumberOrNull, unixToIso,
    listModalities, isFreeModel, openrouterUrl, normalizeModel, normalizeMany,
} from '../src/normalize.js';
import { matchesFilters, sortModels, applyFilters, normalizeSortBy } from '../src/filter.js';
import { getJson, fetchOpenRouterModels, OPENROUTER_MODELS_URL } from '../src/sources.js';

let n = 0;
const t = (name, fn) => {
    const r = fn();
    if (r && typeof r.then === 'function') {
        return r.then(() => { n++; console.log('ok -', name); });
    }
    n++;
    console.log('ok -', name);
};

const raw = (over = {}) => ({
    id: 'openai/gpt-test',
    canonical_slug: 'openai/gpt-test',
    hugging_face_id: 'openai/gpt-test',
    name: 'OpenAI: GPT Test',
    created: 1700000000,
    description: 'A text and image tool-calling model for unit tests.',
    context_length: 128000,
    architecture: {
        modality: 'text+image->text',
        input_modalities: ['text', 'image'],
        output_modalities: ['text'],
        tokenizer: 'GPT',
    },
    pricing: { prompt: '0.0000025', completion: '0.00001', input_cache_read: '0.00000025', web_search: '0.01' },
    top_provider: { context_length: 128000, max_completion_tokens: 16384, is_moderated: true },
    supported_parameters: ['tools', 'tool_choice', 'temperature', 'reasoning'],
    ...over,
});

// ---- conversion helpers ----
t('perTokenToPer1M converts official per-token USD strings', () => {
    assert.equal(perTokenToPer1M('0.00000006'), 0.06);
    assert.equal(perTokenToPer1M('0.0000025'), 2.5);
    assert.equal(perTokenToPer1M(0), 0);
    assert.equal(perTokenToPer1M('0'), 0);
    assert.equal(perTokenToPer1M(null), null);
    assert.equal(perTokenToPer1M(''), null);
    assert.equal(perTokenToPer1M('nope'), null);
});
t('perTokenToPer1M keeps sub-cent prices', () => {
    assert.equal(perTokenToPer1M('0.000000825'), 0.825);
});
t('providerFromId splits on first slash and strips a leading tilde', () => {
    assert.equal(providerFromId('openai/gpt-4o'), 'openai');
    assert.equal(providerFromId('~google/gemini-pro-latest'), 'google');
    assert.equal(providerFromId('solo'), 'solo');
    assert.equal(providerFromId(''), '');
});
t('unixToIso handles seconds and milliseconds', () => {
    assert.equal(unixToIso(1700000000), '2023-11-14T22:13:20.000Z');
    assert.equal(unixToIso(1700000000000), '2023-11-14T22:13:20.000Z');
    assert.equal(unixToIso(null), null);
    assert.equal(unixToIso(-1), null);
});
t('toNumberOrNull', () => {
    assert.equal(toNumberOrNull('128000'), 128000);
    assert.equal(toNumberOrNull(''), null);
    assert.equal(toNumberOrNull('x'), null);
});
t('listModalities prefers arrays and falls back to modality string', () => {
    assert.deepEqual(listModalities({ input_modalities: ['text', 'image'], output_modalities: ['text'] }), {
        input: ['text', 'image'],
        output: ['text'],
    });
    assert.deepEqual(listModalities({ modality: 'text+audio->text' }), {
        input: ['text', 'audio'],
        output: ['text'],
    });
});
t('isFreeModel uses :free suffix or zero prompt+completion', () => {
    assert.equal(isFreeModel({ id: 'google/gemma-4-26b-it:free', pricing: { prompt: '0.001', completion: '0.001' } }), true);
    assert.equal(isFreeModel({ id: 'acme/freeish', pricing: { prompt: '0', completion: '0' } }), true);
    assert.equal(isFreeModel({ id: 'acme/paid', pricing: { prompt: '0.000001', completion: '0' } }), false);
});
t('openrouterUrl', () => {
    assert.equal(openrouterUrl('openai/gpt-4o'), 'https://openrouter.ai/openai/gpt-4o');
    assert.equal(openrouterUrl('~google/gemini-pro-latest'), 'https://openrouter.ai/google/gemini-pro-latest');
});

// ---- normalize ----
t('normalizeModel flattens OpenRouter payload into per-1M USD prices', () => {
    const m = normalizeModel(raw());
    assert.equal(m.id, 'openai/gpt-test');
    assert.equal(m.provider, 'openai');
    assert.equal(m.inputPricePer1M, 2.5);
    assert.equal(m.outputPricePer1M, 10);
    assert.equal(m.cacheReadPricePer1M, 0.25);
    assert.equal(m.webSearchPriceUsd, 0.01);
    assert.equal(m.isFree, false);
    assert.equal(m.supportsTools, true);
    assert.equal(m.supportsReasoning, true);
    assert.equal(m.isModerated, true);
    assert.deepEqual(m.inputModalities, ['text', 'image']);
    assert.equal(m.createdAt, '2023-11-14T22:13:20.000Z');
    assert.equal(m.openrouterUrl, 'https://openrouter.ai/openai/gpt-test');
    assert.equal(m.source, 'openrouter-models');
    assert.equal(m.maxCompletionTokens, 16384);
    assert.equal(m.contextLength, 128000);
});
t('normalizeModel marks zero-price models free and handles missing pricing', () => {
    const free = normalizeModel(raw({ id: 'acme/zero', pricing: { prompt: '0', completion: '0' } }));
    assert.equal(free.isFree, true);
    assert.equal(free.inputPricePer1M, 0);
    const bare = normalizeModel({ id: 'acme/bare' });
    assert.equal(bare.inputPricePer1M, null);
    assert.equal(bare.isFree, false);
    assert.equal(bare.supportsTools, false);
});
t('normalizeMany drops nameless and duplicate ids', () => {
    const out = normalizeMany([raw(), raw(), { name: 'no id' }]);
    assert.equal(out.length, 1);
});

// ---- filters / sort ----
t('normalizeSortBy falls back to newest', () => {
    assert.equal(normalizeSortBy('cheapest_input'), 'cheapest_input');
    assert.equal(normalizeSortBy('nope'), 'newest');
    assert.equal(normalizeSortBy(''), 'newest');
});
t('matchesFilters default empty input keeps every model', () => {
    assert.equal(matchesFilters(normalizeModel(raw()), {}), true);
});
t('provider filter matches org slug, comma list, and leading tilde ids', () => {
    const m = normalizeModel(raw());
    assert.equal(matchesFilters(m, { provider: 'openai' }), true);
    assert.equal(matchesFilters(m, { provider: 'OpenAI' }), true);
    assert.equal(matchesFilters(m, { provider: 'anthropic' }), false);
    assert.equal(matchesFilters(m, { provider: 'anthropic, openai' }), true);
    const g = normalizeModel(raw({ id: '~google/gemini-pro-latest', name: 'Gemini' }));
    assert.equal(matchesFilters(g, { provider: 'google' }), true);
});
t('keyword filter searches name, id, and description', () => {
    const m = normalizeModel(raw());
    assert.equal(matchesFilters(m, { keyword: 'tool-calling' }), true);
    assert.equal(matchesFilters(m, { keyword: 'openai/gpt-test' }), true);
    assert.equal(matchesFilters(m, { keyword: 'claude' }), false);
});
t('context length bounds', () => {
    const m = normalizeModel(raw());
    assert.equal(matchesFilters(m, { minContextLength: 128000 }), true);
    assert.equal(matchesFilters(m, { minContextLength: 128001 }), false);
    assert.equal(matchesFilters(m, { maxContextLength: 64000 }), false);
    assert.equal(matchesFilters(m, { maxContextLength: 128000 }), true);
});
t('max price filters use per-1M USD and reject missing prices', () => {
    const m = normalizeModel(raw()); // input 2.5, output 10
    assert.equal(matchesFilters(m, { maxInputPricePer1M: 2.5 }), true);
    assert.equal(matchesFilters(m, { maxInputPricePer1M: 2.49 }), false);
    assert.equal(matchesFilters(m, { maxOutputPricePer1M: 10 }), true);
    assert.equal(matchesFilters(m, { maxOutputPricePer1M: 9 }), false);
    const bare = normalizeModel({ id: 'acme/bare' });
    assert.equal(matchesFilters(bare, { maxInputPricePer1M: 100 }), false);
});
t('modality and freeOnly filters', () => {
    const m = normalizeModel(raw());
    assert.equal(matchesFilters(m, { modality: 'image' }), true);
    assert.equal(matchesFilters(m, { modality: 'audio' }), false);
    assert.equal(matchesFilters(m, { modality: 'tools' }), true);
    assert.equal(matchesFilters(m, { modality: 'text' }), true);
    assert.equal(matchesFilters(m, { freeOnly: true }), false);
    const free = normalizeModel(raw({ id: 'acme/x:free', pricing: { prompt: '0', completion: '0' } }));
    assert.equal(matchesFilters(free, { freeOnly: true }), true);
});
t('sortModels: newest, cheapest_input, cheapest_output, largest_context', () => {
    const a = normalizeModel(raw({ id: 'a/mid', created: 100, context_length: 8000, pricing: { prompt: '0.000003', completion: '0.000001' } }));
    const b = normalizeModel(raw({ id: 'b/cheap', created: 50, context_length: 4000, pricing: { prompt: '0.000001', completion: '0.000009' } }));
    const c = normalizeModel(raw({ id: 'c/new-big', created: 200, context_length: 200000, pricing: { prompt: '0.000002', completion: '0.000002' } }));
    const missing = normalizeModel({ id: 'd/missing', created: 300 });
    assert.deepEqual(sortModels([a, b, c], 'newest').map((m) => m.id), ['c/new-big', 'a/mid', 'b/cheap']);
    assert.deepEqual(sortModels([a, b, c], 'cheapest_input').map((m) => m.id), ['b/cheap', 'c/new-big', 'a/mid']);
    assert.deepEqual(sortModels([a, b, c], 'cheapest_output').map((m) => m.id), ['a/mid', 'c/new-big', 'b/cheap']);
    assert.deepEqual(sortModels([a, b, c], 'largest_context').map((m) => m.id), ['c/new-big', 'a/mid', 'b/cheap']);
    assert.equal(sortModels([a, missing], 'cheapest_input')[1].id, 'd/missing');
});
t('applyFilters caps maxResults and reports truncated', () => {
    const models = [
        normalizeModel(raw({ id: 'a/1', created: 3 })),
        normalizeModel(raw({ id: 'b/1', created: 2 })),
        normalizeModel(raw({ id: 'c/1', created: 1 })),
    ];
    const out = applyFilters(models, {}, { sortBy: 'newest', maxResults: 2 });
    assert.equal(out.matched, 3);
    assert.equal(out.truncated, true);
    assert.equal(out.models.length, 2);
    assert.equal(out.models[0].id, 'a/1');
});
t('applyFilters default maxResults is 100', () => {
    const models = Array.from({ length: 120 }, (_, i) => normalizeModel(raw({ id: `p/m${i}`, created: i })));
    const out = applyFilters(models, {});
    assert.equal(out.models.length, 100);
    assert.equal(out.truncated, true);
});

t('OPENROUTER_MODELS_URL is the official zero-auth endpoint', () => {
    assert.equal(OPENROUTER_MODELS_URL, 'https://openrouter.ai/api/v1/models');
});

function listen(handler) {
    return new Promise((resolve) => {
        const server = http.createServer(handler);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ server, url: `http://127.0.0.1:${port}` });
        });
    });
}

const asyncTests = async () => {
    await t('getJson returns JSON on 200', async () => {
        const { server, url } = await listen((_req, res) => {
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
        });
        try {
            const data = await getJson(url, { retries: 0, timeoutMs: 2000 });
            assert.deepEqual(data, { ok: true });
        } finally {
            server.close();
        }
    });

    await t('getJson retries 500 then succeeds', async () => {
        let hits = 0;
        const { server, url } = await listen((_req, res) => {
            hits++;
            if (hits === 1) {
                res.writeHead(500, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ err: 'no' }));
                return;
            }
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: true, hits }));
        });
        try {
            const data = await getJson(url, { retries: 2, timeoutMs: 2000 });
            assert.equal(data.ok, true);
            assert.equal(hits, 2);
        } finally {
            server.close();
        }
    });

    await t('getJson honors AbortController per-request timeout', async () => {
        const { server, url } = await listen((_req, res) => {
            setTimeout(() => {
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end('{"late":true}');
            }, 4000);
        });
        const t0 = Date.now();
        try {
            let threw = null;
            try {
                await getJson(url, { retries: 0, timeoutMs: 200 });
            } catch (err) {
                threw = err;
            }
            assert.ok(threw, 'expected timeout');
            assert.ok(Date.now() - t0 < 2000, `timeout took too long: ${Date.now() - t0}ms`);
        } finally {
            server.close();
        }
    });

    await t('getJson honors an outer AbortController so nothing can hang', async () => {
        const { server, url } = await listen((_req, res) => {
            setTimeout(() => {
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end('{"late":true}');
            }, 4000);
        });
        const ctl = AbortSignal.timeout(200);
        const t0 = Date.now();
        try {
            let threw = null;
            try {
                await getJson(url, { retries: 0, timeoutMs: 5000, signal: ctl });
            } catch (err) {
                threw = err;
            }
            assert.ok(threw, 'expected outer abort');
            assert.ok(Date.now() - t0 < 2000, `outer abort took too long: ${Date.now() - t0}ms`);
        } finally {
            server.close();
        }
    });

    await t('getJson fatal 404 does not retry forever', async () => {
        let hits = 0;
        const { server, url } = await listen((_req, res) => {
            hits++;
            res.writeHead(404, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ err: 'no' }));
        });
        try {
            let threw = null;
            try { await getJson(url, { retries: 3, timeoutMs: 2000 }); } catch (e) { threw = e; }
            assert.ok(threw);
            assert.match(threw.message, /HTTP 404/);
            assert.equal(hits, 1);
        } finally {
            server.close();
        }
    });

    // fetchOpenRouterModels is pinned to the official host, so we don't call it
    // against the local server — the timeout primitives above are the same ones it uses.
    assert.equal(typeof fetchOpenRouterModels, 'function');

    console.log(`\n${n} unit tests passed`);
};

await asyncTests();
