import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { API_ROUTES, MailDetailResponseSchema } from '@mri/contracts';
import { createApp } from '../src/app.js';
import { OpenAICompatProvider } from '../src/llm/index.js';
import { createPipeline } from '../src/pipeline/index.js';
import { createStorage } from '../src/storage/index.js';

// Replace only the HTTP exchange with the model. The agents, API and SQLite are real.
it('persists a two-stage assessment across restart and retains extraction on invalid edges', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mri-integration-'));
  const path = join(dir, 'inbox.sqlite');
  const extraction = {
    sender: null, recipients: [], sentAt: null, subject: null,
    summary: 'Ada works at Example.', facts: [], attachmentFacts: [],
  };
  const assessment = {
    level: 'none', rationale: 'Routine introduction.', tags: [],
    entities: [
      { localId: 'p', type: 'person', label: 'Ada', normalizedValue: null, evidence: null },
      { localId: 'o', type: 'organization', label: 'Example', normalizedValue: null, evidence: null },
    ],
    relationships: [{ sourceId: 'p', targetId: 'o', type: 'employed_by', evidence: null }],
  };
  const invalid = { ...assessment, relationships: [{ ...assessment.relationships[0], targetId: 'missing' }] };
  const outputs = [extraction, assessment, extraction, invalid, invalid];
  const fetchFn = vi.fn<typeof fetch>(async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(outputs.shift()) } }] }),
  );
  const provider = new OpenAICompatProvider({ name: 'test', baseUrl: 'http://test.invalid', model: 'test', fetchFn });
  const boot = () => {
    const storage = createStorage(path);
    storage.migrate();
    storage.requeueInterruptedRuns();
    const pipeline = createPipeline(storage, provider);
    pipeline.start();
    return { storage, pipeline, app: createApp({ storage, pipeline, provider }) };
  };
  let server = boot();
  const close = async () => {
    await server.pipeline.stop();
    server.storage.close();
  };
  const submit = async () => {
    const { body } = await request(server.app).post(API_ROUTES.mails)
      .send({ source: 'paste', text: 'Ada works at Example.' }).expect(202);
    await vi.waitFor(() => expect(server.storage.hasActiveRuns()).toBe(false));
    return body.id as string;
  };
  const detail = async (id: string) => {
    const { body } = await request(server.app).get(API_ROUTES.mail(id)).expect(200);
    return MailDetailResponseSchema.parse(body).run;
  };
  try {
    const first = await submit();
    const saved = await detail(first);
    expect(saved.status).toBe('completed');
    expect(saved.relationships).toHaveLength(1);
    expect(saved.entities).toHaveLength(2);
    await close();
    server = boot();
    expect(await detail(first)).toEqual(saved);
    expect(fetchFn).toHaveBeenCalledTimes(2);

    const failed = await detail(await submit());
    expect(failed).toMatchObject({
      status: 'failed', extraction, risk: null, entities: [], relationships: [],
      error: { stage: 'assessment', code: 'invalid_model_output' },
    });
    expect(fetchFn).toHaveBeenCalledTimes(5);
    expect(await detail(first)).toEqual(saved);
  } finally {
    await close();
    rmSync(dir, { recursive: true, force: true });
  }
});
