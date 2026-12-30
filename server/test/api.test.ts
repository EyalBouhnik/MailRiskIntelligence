import { fileURLToPath } from 'node:url';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  API_ROUTES, ApiErrorSchema, CONTRACT_VERSION, CreateMailResponseSchema, ERROR_CODE_STATUS,
  HealthResponseSchema, MailDetailResponseSchema, MailListResponseSchema, MAX_PASTE_CHARS,
  MAX_UPLOAD_BYTES, type ErrorCode, type Provenance,
} from '@mri/contracts';
import { createApp } from '../src/app.js';
import { seedMailbox } from '../src/ingestion/index.js';
import type { LlmProvider, Pipeline, StorageRepo } from '../src/ports/index.js';
import { createStorage } from '../src/storage/index.js';

const provenance: Provenance = {
  mode: 'fixture', provider: 'test', model: null, promptVersion: 'test', contractVersion: CONTRACT_VERSION,
};
const provider: LlmProvider = {
  configured: false, name: 'test', mode: 'unavailable', model: null,
  complete: async () => { throw new Error('No provider calls in API tests'); },
};
const paste = { source: 'paste', text: 'Synthetic message.' };

async function expectError(test: request.Test, code: ErrorCode) {
  const response = await test.expect(ERROR_CODE_STATUS[code]).expect('Content-Type', /json/);
  const { error } = ApiErrorSchema.parse(response.body);
  expect(error.code).toBe(code);
  expect(response.text).not.toContain('private-marker');
  expect(response.body).toEqual({ error });
}

describe('mail API', () => {
  let storage: StorageRepo;
  let app: express.Express;
  const notify = vi.fn();

  beforeEach(() => {
    storage = createStorage(':memory:');
    storage.migrate();
    notify.mockReset();
    const pipeline: Pipeline = {
      notify, start: vi.fn(), stop: async () => {}, isBusy: () => false,
    };
    app = createApp({ storage, pipeline, provider });
  });

  afterEach(() => storage.close());

  it('reports health, empty inbox and missing IDs', async () => {
    const health = await request(app).get(API_ROUTES.health).expect(200);
    expect(HealthResponseSchema.parse(health.body)).toMatchObject({
      contractVersion: CONTRACT_VERSION, llm: { configured: false, mode: 'unavailable' },
      storage: { mailCount: 0, seeded: false },
    });
    const list = await request(app).get(API_ROUTES.mails).expect(200);
    expect(MailListResponseSchema.parse(list.body)).toEqual({ mails: [], processing: false });
    await expectError(request(app).get(API_ROUTES.mail('unknown')), 'not_found');
    await expectError(request(app).post(API_ROUTES.retry('unknown')), 'not_found');
  });

  it('queues uploaded mail with its decoded content and reports the seeded inbox', async () => {
    const bytes = Buffer.from('Subject: Test\r\nContent-Type: text/plain\r\n\r\nMailbox test');
    const response = await request(app).post(API_ROUTES.mails)
      .attach('file', bytes, 'test.eml').expect(202);
    const { id } = CreateMailResponseSchema.parse(response.body);
    const detail = await request(app).get(API_ROUTES.mail(id)).expect(200);
    expect(MailDetailResponseSchema.parse(detail.body)).toMatchObject({
      mail: { id, source: 'upload', subject: 'Test', body: 'Mailbox test', sender: null },
      run: { status: 'queued', risk: null, extraction: null },
    });
    const health = async () => HealthResponseSchema.parse((await request(app).get(API_ROUTES.health)).body);
    expect((await health()).storage).toEqual({ mailCount: 1, seeded: false });
    seedMailbox(storage, fileURLToPath(new URL('../../data/mock_mailbox_data.json', import.meta.url)));
    expect((await health()).storage).toEqual({ mailCount: 11, seeded: true });
    expect(notify).toHaveBeenCalledOnce();
  });

  it('persists before notifying, returns 202 and polls through completion with a controlled worker', async () => {
    let queued: string[] = [];
    notify.mockImplementation(() => { queued = storage.claimableMailIds(); });
    const created = await request(app).post(API_ROUTES.mails).send(paste).expect(202);
    const { id, status } = CreateMailResponseSchema.parse(created.body);
    expect(queued).toEqual([id]);
    expect(status).toBe('queued');
    expect(notify).toHaveBeenCalledOnce();
    const poll = async () => MailListResponseSchema.parse((await request(app).get(API_ROUTES.mails).expect(200)).body);
    expect(await poll()).toMatchObject({
      processing: true, mails: [{ id, riskLevel: null, status: 'queued', provenanceMode: null }],
    });

    storage.markRunStarted(id, provenance);
    storage.setStatus(id, 'extracting');
    storage.saveExtraction(id, {
      sender: null, recipients: [], subject: null, sentAt: null, summary: 'Synthetic',
      facts: [], attachmentFacts: [],
    });
    storage.setStatus(id, 'assessing');
    expect((await poll()).processing).toBe(true);
    storage.saveAssessment(id, {
      level: 'none', rationale: 'Test only', tags: [], entities: [], relationships: [],
    }, provenance);
    expect(await poll()).toMatchObject({
      processing: false, mails: [{ id, riskLevel: 'none', status: 'completed', provenanceMode: 'fixture' }],
    });
    const detail = await request(app).get(API_ROUTES.mail(id)).expect(200);
    expect(MailDetailResponseSchema.parse(detail.body)).toMatchObject({
      mail: { id, source: 'paste', body: paste.text, sender: null, sentAt: null },
      run: { status: 'completed', attempts: 1, extraction: { summary: 'Synthetic' }, risk: { level: 'none' } },
    });
    notify.mockClear();
    await expectError(request(app).post(API_ROUTES.retry(id)), 'conflict');
    expect(storage.getMail(id)).toEqual(detail.body);
    await expectError(request(app).post(API_ROUTES.reanalyze(id)), 'conflict');
    await expectError(request(app).post(API_ROUTES.reanalyze('missing')), 'not_found');
    expect(notify).not.toHaveBeenCalled();
    const enabled = createApp({
      storage, provider: { ...provider, configured: true },
      pipeline: { notify, start: vi.fn(), stop: async () => {}, isBusy: () => false },
    });
    const submit = () => request(enabled).post(API_ROUTES.reanalyze(id));
    const responses = await Promise.all([submit(), submit()]);
    expect(responses.map(r => r.status).sort()).toEqual([202, 409]);
    expect(notify).toHaveBeenCalledTimes(1);
    const pending = (await request(enabled).get(API_ROUTES.mail(id)).expect(200)).body;
    expect(pending.previousRun).toEqual(detail.body.run);
    expect(pending.run.status).toBe('queued');
  });

  it('maps malformed and oversized JSON to safe errors before the router', async () => {
    const post = () => request(app).post(API_ROUTES.mails).type('json');
    await expectError(post().send('{"text":"private-marker"'), 'validation_error');
    await expectError(post().send({ ...paste, text: 'x'.repeat(2 * 1024 * 1024) }), 'payload_too_large');
    expect(storage.countMails()).toBe(0);
    expect(notify).not.toHaveBeenCalled();
  });

  it('keeps unassessed distinct from none and accepts only one concurrent retry', async () => {
    const created = await request(app).post(API_ROUTES.mails).send(paste).expect(202);
    const { id } = CreateMailResponseSchema.parse(created.body);
    const retry = () => request(app).post(API_ROUTES.retry(id));
    await expectError(retry(), 'conflict');
    storage.saveUnassessed(id, {
      stage: 'extraction', code: 'not_configured', message: 'Provider unavailable.', retryable: false,
    }, { ...provenance, mode: 'unavailable', provider: null });
    const result = await request(app).get(API_ROUTES.mails).expect(200);
    expect(MailListResponseSchema.parse(result.body)).toMatchObject({
      processing: false, mails: [{ status: 'unassessed', riskLevel: null, provenanceMode: 'unavailable' }],
    });
    notify.mockClear();
    const responses = await Promise.all([retry(), retry()]);
    expect(responses.map(r => r.status).sort()).toEqual([202, 409]);
    expect(CreateMailResponseSchema.parse(responses.find(r => r.status === 202)!.body)).toEqual({ id, status: 'queued' });
    expect(ApiErrorSchema.parse(responses.find(r => r.status === 409)!.body).error.code).toBe('conflict');
    expect(storage.claimableMailIds()).toEqual([id]);
    expect(notify).toHaveBeenCalledOnce();
  });

  it('accepts exactly the byte limit and stores the whole file', async () => {
    const created = await request(app).post(API_ROUTES.mails)
      .attach('file', Buffer.alloc(MAX_UPLOAD_BYTES, 'x'), 'data.txt').expect(202);
    const { id } = CreateMailResponseSchema.parse(created.body);
    const mail = storage.getMail(id)!.mail;
    expect(mail.source).toBe('upload');
    expect(mail.body.length).toBe(MAX_UPLOAD_BYTES);
    expect(mail.truncated).toBe(true);
    expect(notify).toHaveBeenCalledOnce();
  });

  it('rejects invalid requests with safe envelopes and no jobs', async () => {
    const post = () => request(app).post(API_ROUTES.mails);
    const data = Buffer.from('private-marker');
    await expectError(post(), 'empty_input');
    await expectError(post().send({ ...paste, text: '  ' }), 'empty_input');
    await expectError(post().send({ ...paste, source: 'private-marker' }), 'validation_error');
    await expectError(post().send({ ...paste, text: 'x'.repeat(MAX_PASTE_CHARS + 1) }), 'payload_too_large');
    await expectError(post().type('text').send('private-marker'), 'unsupported_media_type');
    await expectError(post().attach('file', Buffer.alloc(0), 'a.txt'), 'empty_input');
    await expectError(post().attach('file', Buffer.alloc(MAX_UPLOAD_BYTES + 1), 'a.txt'), 'payload_too_large');
    await expectError(post().attach('file', data, 'private-marker.exe'), 'unsupported_media_type');
    await expectError(post().attach('file', data, 'private-marker.pdf'), 'validation_error');
    await expectError(post().attach('wrong', data, 'a.txt'), 'validation_error');
    await expectError(post().type('multipart/form-data').send(data), 'validation_error');
    expect(storage.countMails()).toBe(0);
    expect(notify).not.toHaveBeenCalled();
  });
});
