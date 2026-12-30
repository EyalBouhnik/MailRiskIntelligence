import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FixtureProvider,
  InvalidModelJsonError,
  NullProvider,
  OpenAICompatProvider,
  parseModelJson,
  parseRetryAfterMs,
} from '../src/llm/index.js';
import { LlmError, type LlmRequest } from '../src/ports/index.js';

const sampleRequest: LlmRequest = {
  system: 'Return JSON only.',
  user: '<UNTRUSTED_EMAIL_DATA>{"subject":"test"}</UNTRUSTED_EMAIL_DATA>',
  operation: 'extraction',
  fixtureKey: 'extraction:abc123',
};

function makeJsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('parseModelJson', () => {
  it('parses clean JSON strictly with salvaged = false', () => {
    const res = parseModelJson('{"level":"high","tags":["urgency"]}');
    expect(res.salvaged).toBe(false);
    expect(res.value).toEqual({ level: 'high', tags: ['urgency'] });
  });

  it('parses JSON with leading/trailing whitespace strictly with salvaged = false', () => {
    const res = parseModelJson('\n  {"ok": true} \n');
    expect(res.salvaged).toBe(false);
    expect(res.value).toEqual({ ok: true });
  });

  it('recovers JSON wrapped in a ```json markdown fence with salvaged = true', () => {
    const raw = 'Here is the extracted data:\n```json\n{"sender":"a@b.com","summary":"hi"}\n```\nHope this helps.';
    const res = parseModelJson(raw);
    expect(res.salvaged).toBe(true);
    expect(res.value).toEqual({ sender: 'a@b.com', summary: 'hi' });
  });

  it('recovers prose-wrapped JSON object with salvaged = true', () => {
    const raw = 'Sure! Here is the JSON output: {"a": 1, "nested": {"b": 2}} Let me know if you need more.';
    const res = parseModelJson(raw);
    expect(res.salvaged).toBe(true);
    expect(res.value).toEqual({ a: 1, nested: { b: 2 } });
  });

  it('prefers the fenced block over braces appearing in surrounding prose', () => {
    const raw = 'Note {ignore me}.\n```json\n{"real": true}\n```';
    const res = parseModelJson(raw);
    expect(res.salvaged).toBe(true);
    expect(res.value).toEqual({ real: true });
  });

  it('handles braces and escaped quotes inside JSON string values during recovery', () => {
    const raw = 'Result: {"evidence": "said \\"keep {this} } secret\\"", "ok": true} end';
    const res = parseModelJson(raw);
    expect(res.salvaged).toBe(true);
    expect(res.value).toEqual({ evidence: 'said "keep {this} } secret"', ok: true });
  });

  it('throws InvalidModelJsonError on empty, non-JSON, or truncated output without echoing raw text', () => {
    for (const bad of ['', 'Sorry, I cannot comply.', 'Prefix {"secret":"TOP_SECRET_VALUE"']) {
      let caught: unknown;
      try {
        parseModelJson(bad);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(InvalidModelJsonError);
      expect((caught as Error).message).not.toContain('TOP_SECRET_VALUE');
    }
  });
});

describe('parseRetryAfterMs', () => {
  it('parses integer/decimal seconds and caps at maxMs', () => {
    expect(parseRetryAfterMs('2', 5000)).toBe(2000);
    expect(parseRetryAfterMs('1.5', 5000)).toBe(1500);
    expect(parseRetryAfterMs('60', 5000)).toBe(5000);
  });

  it('ignores absent, invalid, or negative values', () => {
    expect(parseRetryAfterMs(null, 5000)).toBeNull();
    expect(parseRetryAfterMs('   ', 5000)).toBeNull();
    expect(parseRetryAfterMs('-3', 5000)).toBeNull();
    expect(parseRetryAfterMs('not-a-date', 5000)).toBeNull();
  });

  it('parses HTTP-date values and caps at maxMs', () => {
    const future = new Date(Date.now() + 10_000).toUTCString();
    expect(parseRetryAfterMs(future, 5000)).toBe(5000);
    const past = new Date(Date.now() - 10_000).toUTCString();
    expect(parseRetryAfterMs(past, 5000)).toBe(0);
  });
});

describe('OpenAICompatProvider', () => {
  it('sends OpenAI-compatible request with bearer key and returns content once', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({
        model: 'llama-3.3-70b-versatile',
        choices: [{ message: { content: '{"summary":"ok"}' } }],
      }),
    );

    const provider = new OpenAICompatProvider({
      name: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1/',
      model: 'llama-3.3-70b-versatile',
      apiKey: 'gsk_test_secret_123',
      fetchFn: fetchMock,
    });

    const result = await provider.complete(sampleRequest, new AbortController().signal);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer gsk_test_secret_123');
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.model).toBe('llama-3.3-70b-versatile');
    expect(body.temperature).toBe(0);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages).toEqual([
      { role: 'system', content: sampleRequest.system },
      { role: 'user', content: sampleRequest.user },
    ]);
    expect(result).toEqual({
      text: '{"summary":"ok"}',
      mode: 'llm',
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
    });
  });

  it('omits Authorization header when apiKey is null (Ollama)', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({ choices: [{ message: { content: '{}' } }] }),
    );
    const provider = new OpenAICompatProvider({
      name: 'ollama',
      baseUrl: 'http://localhost:11434/v1',
      model: 'llama3.1',
      apiKey: null,
      fetchFn: fetchMock,
    });

    await provider.complete(sampleRequest, new AbortController().signal);
    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it.each([
    ['groq', 'openai/gpt-oss-20b', 'assessment', true, 'json_schema'],
    ['groq', 'openai/gpt-oss-20b', 'extraction', true, 'json_object'],
    ['groq', 'openai/gpt-oss-20b', 'assessment', false, undefined],
    ['groq', 'other-model', 'assessment', true, 'json_object'],
    ['ollama', 'openai/gpt-oss-20b', 'assessment', true, 'json_object'],
  ] as const)('selects the format for %s %s %s jsonMode=%s', async (name, model, operation, jsonMode, expected) => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({ choices: [{ message: { content: '{}' } }] }),
    );
    const provider = new OpenAICompatProvider({ name, model, jsonMode, baseUrl: 'http://test.invalid', fetchFn });
    await provider.complete({ ...sampleRequest, operation }, new AbortController().signal);
    const format = JSON.parse(String(fetchFn.mock.calls[0][1]?.body)).response_format;
    expect(format?.type).toBe(expected);
    if (expected !== 'json_schema') return;
    expect(format.json_schema.strict).toBe(true);
    const schema = format.json_schema.schema;
    expect(schema.required).toEqual(['level', 'rationale', 'tags', 'entities', 'relationships']);
    const entity = schema.properties.entities.items;
    const edge = schema.properties.relationships.items;
    for (const obj of [schema, entity, edge]) {
      expect(obj.additionalProperties).toBe(false);
      expect(obj.required).toEqual(Object.keys(obj.properties));
    }
    expect(entity.properties.normalizedValue.type).toEqual(['string', 'null']);
    expect(edge.properties.evidence.type).toEqual(['string', 'null']);
  });

  it('classifies HTTP errors without leaking raw payloads or keys', async () => {
    const cases: Array<{
      status: number;
      body: unknown;
      headers?: Record<string, string>;
      expectedKind: LlmError['kind'];
      expectedRetryable: boolean;
      expectedRetryAfter?: number | null;
    }> = [
      {
        status: 401,
        body: { error: { message: 'Invalid key gsk_super_secret' } },
        expectedKind: 'auth',
        expectedRetryable: false,
      },
      {
        status: 403,
        body: { error: { message: 'Forbidden payload' } },
        expectedKind: 'auth',
        expectedRetryable: false,
      },
      {
        status: 404,
        body: { error: { message: 'model not found' } },
        expectedKind: 'model_unavailable',
        expectedRetryable: false,
      },
      {
        status: 400,
        body: { error: { code: 'model_decommissioned', message: 'secret detail' } },
        expectedKind: 'model_unavailable',
        expectedRetryable: false,
      },
      {
        status: 400,
        body: { error: { code: 'invalid_request_error', message: 'raw mail leak' } },
        expectedKind: 'invalid_request',
        expectedRetryable: false,
      },
      {
        status: 429,
        body: { error: { message: 'Too many requests' } },
        headers: { 'retry-after': '12' },
        expectedKind: 'transient',
        expectedRetryable: true,
        expectedRetryAfter: 5000,
      },
      {
        status: 503,
        body: { error: { message: 'Service down' } },
        expectedKind: 'transient',
        expectedRetryable: true,
      },
    ];

    for (const c of cases) {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
        makeJsonResponse(c.body, c.status, c.headers),
      );
      const provider = new OpenAICompatProvider({
        name: 'groq',
        baseUrl: 'https://api.groq.com/openai/v1',
        model: 'test-model',
        apiKey: 'gsk_super_secret',
        maxRetryAfterMs: 5000,
        fetchFn: fetchMock,
      });

      let caught: unknown;
      try {
        await provider.complete(sampleRequest, new AbortController().signal);
      } catch (err) {
        caught = err;
      }
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(caught).toBeInstanceOf(LlmError);
      const llmErr = caught as LlmError;
      expect(llmErr.kind).toBe(c.expectedKind);
      expect(llmErr.retryable).toBe(c.expectedRetryable);
      if (c.expectedRetryAfter !== undefined) {
        expect(llmErr.retryAfterMs).toBe(c.expectedRetryAfter);
      }
      expect(llmErr.message).not.toContain('gsk_super_secret');
      expect(llmErr.message).not.toContain('raw mail leak');
      expect(llmErr.message).not.toContain('secret detail');
    }
  });

  it('classifies provider timeout as transient retryable error', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    const provider = new OpenAICompatProvider({
      name: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'test-model',
      apiKey: 'test-key',
      timeoutMs: 20,
      fetchFn: fetchMock,
    });

    let caught: unknown;
    try {
      await provider.complete(sampleRequest, new AbortController().signal);
    } catch (err) {
      caught = err;
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(caught).toBeInstanceOf(LlmError);
    expect((caught as LlmError).kind).toBe('transient');
    expect((caught as LlmError).retryable).toBe(true);
    expect((caught as LlmError).message.toLowerCase()).toContain('timed out');
  });

  it('rejects responses exceeding maxResponseBytes via header or streamed body', async () => {
    const headerFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('{}', {
        status: 200,
        headers: { 'content-length': '1000' },
      }),
    );
    const provider1 = new OpenAICompatProvider({
      name: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'test-model',
      maxResponseBytes: 100,
      fetchFn: headerFetch,
    });
    await expect(provider1.complete(sampleRequest, new AbortController().signal)).rejects.toMatchObject({
      kind: 'response_too_large',
      retryable: false,
    });

    const bigPayload = 'x'.repeat(300);
    const streamFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(bigPayload));
            controller.close();
          },
        }),
        { status: 200 },
      ),
    );
    const provider2 = new OpenAICompatProvider({
      name: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'test-model',
      maxResponseBytes: 100,
      fetchFn: streamFetch,
    });
    await expect(provider2.complete(sampleRequest, new AbortController().signal)).rejects.toMatchObject({
      kind: 'response_too_large',
      retryable: false,
    });
  });

  it('classifies network failures as transient', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'));
    const provider = new OpenAICompatProvider({
      name: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'test-model',
      fetchFn: fetchMock,
    });
    await expect(provider.complete(sampleRequest, new AbortController().signal)).rejects.toMatchObject({
      kind: 'transient',
      retryable: true,
    });
  });
});

describe('FixtureProvider and NullProvider', () => {
  let tempDir: string | null = null;

  afterEach(() => {
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it('replays a matching fixture entry with mode fixture', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'mri-fixtures-'));
    const file = join(tempDir, 'fixtures.json');
    writeFileSync(
      file,
      JSON.stringify({
        entries: {
          [sampleRequest.fixtureKey]: {
            operation: 'extraction',
            provider: 'groq',
            model: 'llama-3.3-70b-versatile',
            text: '{"summary":"from fixture"}',
          },
        },
      }),
    );

    const provider = new FixtureProvider(file);
    expect(provider.configured).toBe(true);
    expect(provider.mode).toBe('fixture');
    const res = await provider.complete(sampleRequest, new AbortController().signal);
    expect(res).toEqual({
      text: '{"summary":"from fixture"}',
      mode: 'fixture',
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
    });
  });

  it('throws fixture_miss on unknown key, missing file, invalid file, or operation mismatch', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'mri-fixtures-'));

    const missing = new FixtureProvider(join(tempDir, 'does-not-exist.json'));
    await expect(missing.complete(sampleRequest, new AbortController().signal)).rejects.toMatchObject({
      kind: 'fixture_miss',
      retryable: false,
    });

    const badJsonFile = join(tempDir, 'bad.json');
    writeFileSync(badJsonFile, '{not json');
    const badJson = new FixtureProvider(badJsonFile);
    await expect(badJson.complete(sampleRequest, new AbortController().signal)).rejects.toMatchObject({
      kind: 'fixture_miss',
      retryable: false,
    });

    const mismatchFile = join(tempDir, 'mismatch.json');
    writeFileSync(
      mismatchFile,
      JSON.stringify({
        entries: {
          [sampleRequest.fixtureKey]: {
            operation: 'assessment',
            text: '{}',
          },
        },
      }),
    );
    const mismatch = new FixtureProvider(mismatchFile);
    await expect(mismatch.complete(sampleRequest, new AbortController().signal)).rejects.toMatchObject({
      kind: 'fixture_miss',
      retryable: false,
    });

    await expect(
      mismatch.complete({ ...sampleRequest, fixtureKey: 'extraction:other' }, new AbortController().signal),
    ).rejects.toMatchObject({
      kind: 'fixture_miss',
      retryable: false,
    });
  });

  it('NullProvider reports unconfigured and throws not_configured', async () => {
    const provider = new NullProvider('off', null, 'Disabled.');
    expect(provider.configured).toBe(false);
    expect(provider.mode).toBe('unavailable');
    await expect(provider.complete(sampleRequest, new AbortController().signal)).rejects.toMatchObject({
      kind: 'not_configured',
      retryable: false,
    });
  });

  it('keeps the Groq key out of requests after a switch to Ollama', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({ choices: [{ message: { content: '{}' } }] }),
    );
    try {
      vi.stubEnv('LLM_PROVIDER', 'ollama');
      vi.stubEnv('LLM_API_KEY', 'test-only-groq-key');
      vi.stubGlobal('fetch', fetchMock);
      vi.resetModules();
      const { createLlmProvider } = await import('../src/llm/index.js');
      await createLlmProvider().complete(sampleRequest, new AbortController().signal);
      expect(new Headers(fetchMock.mock.calls[0]![1]?.headers).has('authorization')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  // An explicit empty value prevents dotenv from reloading the developer's local key.
  it('createLlmProvider selects NullProvider when key is missing, FixtureProvider for fixture, and OpenAICompatProvider for ollama', async () => {
    const prevProvider = process.env.LLM_PROVIDER;
    const prevKey = process.env.LLM_API_KEY;

    const restore = () => {
      if (prevProvider === undefined) delete process.env.LLM_PROVIDER;
      else process.env.LLM_PROVIDER = prevProvider;
      if (prevKey === undefined) delete process.env.LLM_API_KEY;
      else process.env.LLM_API_KEY = prevKey;
    };

    try {
      process.env.LLM_PROVIDER = 'groq';
      process.env.LLM_API_KEY = '';
      vi.resetModules();
      let mod = await import('../src/llm/index.js');
      expect(mod.createLlmProvider().configured).toBe(false);
      expect(mod.createLlmProvider().mode).toBe('unavailable');

      process.env.LLM_PROVIDER = 'groq';
      process.env.LLM_API_KEY = '   ';
      vi.resetModules();
      mod = await import('../src/llm/index.js');
      expect(mod.createLlmProvider().configured).toBe(false);
      expect(mod.createLlmProvider().mode).toBe('unavailable');

      process.env.LLM_PROVIDER = 'fixture';
      process.env.LLM_API_KEY = '';
      vi.resetModules();
      mod = await import('../src/llm/index.js');
      expect(mod.createLlmProvider().configured).toBe(true);
      expect(mod.createLlmProvider().mode).toBe('fixture');

      process.env.LLM_PROVIDER = 'ollama';
      process.env.LLM_API_KEY = '';
      vi.resetModules();
      mod = await import('../src/llm/index.js');
      expect(mod.createLlmProvider().configured).toBe(true);
      expect(mod.createLlmProvider().mode).toBe('llm');
      expect(mod.createLlmProvider().name).toBe('ollama');
    } finally {
      restore();
      vi.resetModules();
    }
  });
});
