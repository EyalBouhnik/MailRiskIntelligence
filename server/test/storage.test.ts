import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CONTRACT_VERSION, type ExtractionResult, type Provenance, type RiskAssessment,
} from '@mri/contracts';
import { fromPastedText, seedMailbox } from '../src/ingestion/index.js';
import { createStorage } from '../src/storage/index.js';
import { canonicalKey } from '../src/storage/canonicalKey.js';

const seedFile = fileURLToPath(new URL('../../data/mock_mailbox_data.json', import.meta.url));
const provenance: Provenance = {
  mode: 'fixture', provider: 'test', model: null, promptVersion: 'test', contractVersion: CONTRACT_VERSION,
};
const extraction: ExtractionResult = {
  sender: null, recipients: [], subject: null, sentAt: null, summary: 'A reference',
  facts: [], attachmentFacts: [],
};
const assessment: RiskAssessment = {
  level: 'low', tags: ['routine-notice'], rationale: 'Test assessment',
  entities: [
    { localId: 'org', label: 'Supplier', type: 'organization', normalizedValue: 'Pay@Example.org', evidence: null },
    { localId: 'acct', label: 'ending 6621', type: 'account', normalizedValue: '6621', evidence: null },
  ],
  relationships: [{ sourceId: 'org', targetId: 'acct', type: 'references_account', evidence: null }],
};

describe('SQLite storage', () => {
  let db: ReturnType<typeof createStorage>;
  let directory: string;
  let path: string;

  beforeEach(() => {
    directory = mkdtempSync(join(process.cwd(), 'storage-test-'));
    path = join(directory, 'test.sqlite');
    db = createStorage(path);
    db.migrate();
  });

  afterEach(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  function insert(text: string) {
    const mail = fromPastedText(text);
    db.insertMail(mail);
    return mail.id;
  }

  it('requeues only Groq-throttled seeds once, preserving finished work and uploaded data', () => {
    seedMailbox(db, seedFile);
    const groq = { ...provenance, provider: 'groq', mode: 'llm' } as const;
    const limited = { stage: 'assessment', code: 'llm_rate_limited', message: 'Wait', retryable: true } as const;
    db.saveAssessment('E001', assessment, groq);
    const completed = db.getMail('E001');
    db.saveExtraction('E002', extraction);
    db.saveFailure('E002', limited, groq);
    db.saveFailure('E003', { ...limited, code: 'invalid_model_output' }, groq);
    db.saveFailure('E004', limited, { ...groq, provider: 'ollama' });
    const pasted = fromPastedText('User-provided content');
    db.insertMail(pasted);
    db.saveFailure(pasted.id, limited, groq);

    expect(db.requeueRateLimitedSeeds()).toBe(1);
    expect(db.requeueRateLimitedSeeds()).toBe(0);
    expect(db.getMail('E001')).toEqual(completed);
    expect(db.getMail('E002')!.run).toMatchObject({ status: 'queued', extraction, error: null });
    for (const id of ['E003', 'E004', pasted.id]) expect(db.getStatus(id)).toBe('failed');
  });

  it('seeds twice without duplicates or resetting existing runs, preserving E004 evidence', () => {
    seedMailbox(db, seedFile);
    db.migrate();
    seedMailbox(db, seedFile);
    expect(db.countMails()).toBe(10);
    expect(db.claimableMailIds()).toEqual(Array.from({ length: 10 }, (_, i) => 'E0' + String(i + 1).padStart(2, '0')));
    const invoice = db.getMail('E004')!.mail.attachments[0];
    expect(invoice.filename).toBe('invoice_NS-4471.pdf');
    expect(invoice.text).toContain('6621');
    expect(invoice.text).toContain('9902');
    db.saveAssessment('E004', assessment, provenance);
    seedMailbox(db, seedFile);
    expect(db.getStatus('E004')).toBe('completed');
    const first = insert('First');
    const second = insert('Second');
    const ids = db.listMailSummaries().map(row => row.id);
    expect(ids[0]).toBe('E010');
    expect(ids.slice(-3)).toEqual(['E009', second, first]);
  });

  it('keeps completed results on disk and requeues only interrupted work', () => {
    const done = insert('Done');
    const a = insert('Interrupted A');
    const b = insert('Interrupted B');
    for (const id of [done, a, b]) {
      db.markRunStarted(id, provenance);
      db.setStatus(id, 'extracting');
      if (id !== a) {
        db.saveExtraction(id, extraction);
        db.setStatus(id, 'assessing');
      }
    }
    db.saveAssessment(done, assessment, provenance);
    const saved = db.getMail(done);
    expect(saved?.run).toMatchObject({ status: 'completed', extraction, risk: assessment, attempts: 1, provenance });
    db.close();
    db = createStorage(path);
    db.migrate();
    expect(db.requeueInterruptedRuns()).toBe(2);
    expect(db.requeueInterruptedRuns()).toBe(0);
    expect(db.claimableMailIds()).toEqual([a, b]);
    expect(db.getMail(done)).toEqual(saved);
    expect(db.getMail(b)?.run.extraction).toEqual(extraction);
    expect(db.listMailSummaries().find(m => m.id === done)).toMatchObject({
      riskLevel: 'low', riskTags: ['routine-notice'], provenanceMode: 'fixture',
    });
  });

  it('preserves valid A output on B failure and clears stale results on retry', () => {
    const id = insert('Retry');
    db.markRunStarted(id, provenance);
    db.saveExtraction(id, extraction);
    const error = { stage: 'assessment', code: 'timeout', message: 'Try again', retryable: true } as const;
    db.saveFailure(id, error, provenance);
    expect(db.getMail(id)?.run).toMatchObject({ status: 'failed', extraction, error, risk: null });
    expect(db.hasActiveRuns()).toBe(false);
    db.setStatus(id, 'queued');
    expect(db.getMail(id)?.run).toMatchObject({
      status: 'queued', error: null, risk: null, attempts: 1, provenance: null, finishedAt: null,
    });
    db.markRunStarted(id, provenance);
    db.saveExtraction(id, extraction);
    db.saveAssessment(id, assessment, provenance);
    expect(db.getMail(id)?.run.attempts).toBe(2);
    expect(() => db.setStatus(id, 'queued')).toThrow();
    db.queueReanalysis(id);
    expect(db.listAllEntities()).toEqual([]);
    expect(db.listMailSummaries()[0]).toMatchObject({ riskLevel: null, riskTags: [] });
    db.saveAssessment(id, assessment, provenance);
    expect(db.listAllRelationships()).toHaveLength(1);
  });

  it('retains the last successful run through restart, a failed replacement and recovery', () => {
    const id = insert('Repeat');
    db.markRunStarted(id, provenance);
    db.saveExtraction(id, extraction);
    db.saveAssessment(id, assessment, provenance);
    const saved = db.getMail(id)!.run;
    db.queueReanalysis(id);
    expect(() => db.queueReanalysis(id)).toThrow();
    const next = { ...provenance, model: 'replacement' };
    db.markRunStarted(id, next);
    db.setStatus(id, 'assessing');
    db.saveExtraction(id, { ...extraction, summary: 'Pending' });
    db.close();
    db = createStorage(path);
    db.migrate();
    expect(db.requeueInterruptedRuns()).toBe(1);
    expect(db.getMail(id)).toMatchObject({ previousRun: saved, run: { status: 'queued', risk: null } });
    const error = { stage: 'assessment', code: 'llm_timeout', message: 'Timeout', retryable: true } as const;
    db.saveFailure(id, error, next);
    expect(db.getMail(id)!.run).toEqual({ ...saved, attempts: 2, error });
    expect(db.getMail(id)!.previousRun).toBeUndefined();
    db.queueReanalysis(id);
    db.saveUnassessed(id, { ...error, stage: 'extraction' }, next);
    expect(db.getMail(id)!.run.risk).toEqual(assessment);
    db.queueReanalysis(id);
    db.markRunStarted(id, next);
    db.saveExtraction(id, { ...extraction, summary: 'Updated' });
    db.saveAssessment(id, { ...assessment, level: 'medium' }, next);
    expect(db.getMail(id)!.run).toMatchObject({
      risk: { level: 'medium' }, extraction: { summary: 'Updated' }, error: null, provenance: next,
    });
    expect(db.listAllRelationships()).toHaveLength(1);
    expect(db.listAllEntities()).toHaveLength(2);
    expect(db.getMail(id)!.previousRun).toBeUndefined();
  });

  it('resolves reused local IDs per mail and rejects another mail’s endpoint', () => {
    const first = insert('A');
    const second = insert('B');
    for (const id of [first, second]) db.saveAssessment(id, assessment, provenance);
    const nodes = db.listAllEntities();
    expect(new Set(nodes.map(n => n.id)).size).toBe(4);
    for (const edge of db.listAllRelationships()) {
      const local = nodes.filter(n => n.mailId === edge.mailId);
      expect(edge.sourceEntityId).toBe(local[0].id);
      expect(edge.targetEntityId).toBe(local[1].id);
      expect(local.map(n => n.canonicalKey)).toEqual(['example.org', null]);
    }
    const original = db.getMail(second);
    expect(() => db.saveAssessment(second, {
      ...assessment, entities: [assessment.entities[0]],
    }, provenance)).toThrow();
    expect(db.getMail(second)).toEqual(original);
    expect(db.listAllRelationships()).toHaveLength(2);
  });

  it('rolls back replacement entity rows when SQLite fails to write an edge', () => {
    const id = insert('Rollback');
    db.saveAssessment(id, assessment, provenance);
    const original = db.getMail(id);
    const connection = new DatabaseSync(path);
    try {
      connection.exec(`CREATE TRIGGER fail_edge BEFORE INSERT ON relationships
        BEGIN SELECT RAISE(ABORT, 'test write failure'); END;`);
    } finally {
      connection.close();
    }
    expect(() => db.saveAssessment(id, { ...assessment, level: 'high' }, provenance)).toThrow('test write failure');
    expect(db.getMail(id)).toEqual(original);
  });
});

it('uses exact identities and never merges amounts, short or masked accounts', () => {
  const key = (type: 'account' | 'amount' | 'person' | 'location', label: string, normalizedValue: string | null = null) =>
    canonicalKey({ localId: 'id', type, label, normalizedValue, evidence: null });
  expect(key('person', 'Ada', 'ADA@example.org')).toBe('ada@example.org');
  expect(key('person', 'Ada Smith')).toBe('ada smith');
  expect(key('location', 'London')).toBe('london');
  expect(key('amount', '12345678')).toBeNull();
  expect(key('account', '1234-5678')).toBe('12345678');
  expect(key('account', '1234567')).toBeNull();
  for (const label of ['ending 12345678', '****12345678', 'XX12345678', '…12345678']) {
    expect(key('account', label, '12345678')).toBeNull();
  }
});
