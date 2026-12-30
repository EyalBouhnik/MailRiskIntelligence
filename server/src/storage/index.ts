import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  CanonicalMailSchema, EntityTypeSchema, ExtractionResultSchema, MailDetailResponseSchema, MailSummarySchema,
  PipelineErrorSchema, ProcessingRunViewSchema, ProcessingStatusSchema, ProvenanceSchema, RiskAssessmentSchema,
  StoredEntitySchema, StoredRelationshipSchema, normalizeRiskCandidate,
  type CanonicalMail, type ExtractionResult, type MailSummary, type PipelineError,
  type ProcessingStatus, type Provenance, type RiskAssessment,
} from '@mri/contracts';
import type { MailRecord, StorageRepo } from '../ports/index.js';
import { AppError } from '../errors.js';
import { canonicalKey } from './canonicalKey.js';

const schema = readFileSync(new URL('../../schema.sql', import.meta.url), 'utf8');
const graphEntities = StoredEntitySchema.extend({ type: EntityTypeSchema }).array();
const provenanceColumns = 'mode=?, provider=?, model=?, prompt_version=?, contract_version=?';
const clearError = 'error_stage=NULL, error_code=NULL, error_message=NULL, error_retryable=NULL';

function provenanceValues(input: Provenance) {
  const p = ProvenanceSchema.parse(input);
  return [p.mode, p.provider, p.model, p.promptVersion, p.contractVersion];
}

function decode(value: unknown): unknown {
  return typeof value === 'string' ? JSON.parse(value) : null;
}

class SqliteStorage implements StorageRepo {
  constructor(private readonly db: DatabaseSync) {}

  migrate(): void {
    this.db.exec(schema);
  }

  close(): void {
    this.db.close();
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  insertMail(input: CanonicalMail): boolean {
    const mail = CanonicalMailSchema.parse(input);
    return this.transaction(() => {
      const result = this.db.prepare(`
        INSERT INTO mails (id, source, sender, recipients_json, sent_at, subject, body,
                           attachments_json, received_at, truncated)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
      `).run(mail.id, mail.source, mail.sender, JSON.stringify(mail.recipients), mail.sentAt,
        mail.subject, mail.body, JSON.stringify(mail.attachments), mail.receivedAt, Number(mail.truncated));
      if (!result.changes) return false;
      this.db.prepare("INSERT INTO processing_runs (mail_id, status) VALUES (?, 'queued')").run(mail.id);
      return true;
    });
  }

  countMails(): number {
    return Number(this.db.prepare('SELECT count(*) AS n FROM mails').get()!.n);
  }

  getStatus(id: string): ProcessingStatus | null {
    const row = this.db.prepare('SELECT status FROM processing_runs WHERE mail_id=?').get(id);
    return row ? ProcessingStatusSchema.parse(row.status) : null;
  }

  claimableMailIds(): string[] {
    return this.db.prepare(`
      SELECT m.id FROM mails m JOIN processing_runs r ON m.id=r.mail_id
      WHERE r.status='queued' ORDER BY julianday(m.received_at), m.rowid
    `).all().map(row => String(row.id));
  }

  hasActiveRuns(): boolean {
    return !!this.db.prepare(`
      SELECT 1 FROM processing_runs WHERE status IN ('queued','extracting','assessing') LIMIT 1
    `).get();
  }

  listMailSummaries(): MailSummary[] {
    return this.db.prepare(`
      SELECT m.id, sender, subject, sent_at AS sentAt, received_at AS receivedAt,
             json_array_length(attachments_json) AS attachmentCount, status, mode AS provenanceMode,
             risk_level AS riskLevel, json_extract(risk_json, '$.tags') AS riskTags
      FROM mails m JOIN processing_runs r ON m.id=r.mail_id
      ORDER BY julianday(sent_at) DESC NULLS LAST, julianday(received_at) DESC, m.rowid DESC
    `).all().map(row => MailSummarySchema.parse({ ...row, riskTags: decode(row.riskTags) ?? [] }));
  }

  getMail(id: string): MailRecord | null {
    const row = this.db.prepare(`
      SELECT m.*, r.*, s.run_json AS previous_run FROM mails m JOIN processing_runs r ON m.id=r.mail_id
      LEFT JOIN reanalysis_snapshots s ON s.mail_id=m.id WHERE m.id=?
    `).get(id);
    if (!row) return null;
    return MailDetailResponseSchema.parse({
      mail: {
        id, source: row.source, sender: row.sender, recipients: decode(row.recipients_json),
        sentAt: row.sent_at, subject: row.subject, body: row.body, receivedAt: row.received_at,
        attachments: decode(row.attachments_json), truncated: Boolean(row.truncated),
      },
      previousRun: decode(row.previous_run) ?? undefined,
      run: {
        status: row.status, attempts: row.attempts, startedAt: row.started_at, finishedAt: row.finished_at,
        extraction: decode(row.extraction_json), risk: decode(row.risk_json),
        entities: this.entities(id), relationships: this.relationships(id),
        error: row.error_stage === null ? null : {
          stage: row.error_stage, code: row.error_code, message: row.error_message,
          retryable: Boolean(row.error_retryable),
        },
        provenance: row.mode === null ? null : {
          mode: row.mode, provider: row.provider, model: row.model,
          promptVersion: row.prompt_version, contractVersion: row.contract_version,
        },
      },
    });
  }

  queueReanalysis(id: string): void {
    this.transaction(() => {
      const record = this.getMail(id);
      if (!record) throw new AppError('not_found', 'Message not found.');
      if (record.run.status !== 'completed' || !record.run.risk) {
        throw new AppError('conflict', 'Only a completed analysis can be replaced.');
      }
      this.db.prepare('INSERT INTO reanalysis_snapshots (mail_id, run_json) VALUES (?, ?)')
        .run(id, JSON.stringify({ ...record.run, error: null }));
      // Existing graph rows stay intact until saveAssessment commits a replacement.
      this.resetForQueue(id);
    });
  }

  private resetForQueue(id: string): void {
    this.db.prepare(`
      UPDATE processing_runs SET status='queued', started_at=NULL, finished_at=NULL,
        extraction_json=NULL, risk_json=NULL, risk_level=NULL, ${clearError},
        mode=NULL, provider=NULL, model=NULL, prompt_version=NULL, contract_version=NULL
      WHERE mail_id=?
    `).run(id);
  }

  setStatus(id: string, status: ProcessingStatus): void {
    if (status !== 'queued') {
      this.db.prepare('UPDATE processing_runs SET status=? WHERE mail_id=?').run(status, id);
      return;
    }
    this.transaction(() => {
      const current = this.getStatus(id);
      if (current !== 'failed' && current !== 'unassessed') {
        throw new AppError('conflict', 'Only failed or unassessed messages can be retried.');
      }
      this.resetForQueue(id);
    });
  }

  // Explicit offline recovery. Never replay personal uploads, completed results or other errors.
  requeueRateLimitedSeeds(): number {
    return Number(this.db.prepare(`
      UPDATE processing_runs SET status='queued', started_at=NULL, finished_at=NULL,
        ${clearError}
      WHERE status='failed' AND error_code='llm_rate_limited' AND provider='groq'
        AND mail_id IN (SELECT id FROM mails WHERE source='seed')
    `).run().changes);
  }

  requeueInterruptedRuns(): number {
    return Number(this.db.prepare(`
      UPDATE processing_runs SET status='queued', started_at=NULL
      WHERE status IN ('extracting','assessing')
    `).run().changes);
  }

  markRunStarted(id: string, provenance: Provenance): void {
    this.db.prepare(`
      UPDATE processing_runs SET started_at=?, attempts=attempts+1, ${provenanceColumns}
      WHERE mail_id=?
    `).run(new Date().toISOString(), ...provenanceValues(provenance), id);
  }

  saveExtraction(id: string, extraction: ExtractionResult): void {
    const result = ExtractionResultSchema.parse(extraction);
    this.db.prepare('UPDATE processing_runs SET extraction_json=? WHERE mail_id=?')
      .run(JSON.stringify(result), id);
  }

  private clearGraph(id: string): void {
    // The schema cascades from entities to both relationship endpoints.
    this.db.prepare('DELETE FROM entities WHERE mail_id=?').run(id);
  }

  saveAssessment(id: string, input: RiskAssessment, provenance: Provenance): void {
    const parsed = RiskAssessmentSchema.safeParse(normalizeRiskCandidate(input));
    if (!parsed.success) throw new Error('Invalid assessment or unresolved graph endpoint.');
    const risk = parsed.data;
    this.transaction(() => {
      this.clearGraph(id);
      const ids = new Map<string, string>();
      const entity = this.db.prepare(`
        INSERT INTO entities (id, mail_id, local_id, type, label, normalized_value, canonical_key, evidence)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const e of risk.entities) {
        const rowId = randomUUID();
        entity.run(rowId, id, e.localId, e.type, e.label, e.normalizedValue, canonicalKey(e), e.evidence);
        ids.set(e.localId, rowId);
      }
      const edge = this.db.prepare(`
        INSERT INTO relationships (id, mail_id, source_entity_id, target_entity_id, type, evidence)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const rel of risk.relationships) {
        const source = ids.get(rel.sourceId);
        const target = ids.get(rel.targetId);
        if (!source || !target) throw new Error('Unresolved graph endpoint.');
        edge.run(randomUUID(), id, source, target, rel.type, rel.evidence);
      }
      const result = this.db.prepare(`
        UPDATE processing_runs SET status='completed', risk_json=?, risk_level=?, finished_at=?,
          ${clearError}, ${provenanceColumns} WHERE mail_id=?
      `).run(JSON.stringify(risk), risk.level, new Date().toISOString(), ...provenanceValues(provenance), id);
      if (!result.changes) throw new Error('Missing processing run.');
      this.db.prepare('DELETE FROM reanalysis_snapshots WHERE mail_id=?').run(id);
    });
  }

  private finishWithoutRisk(id: string, status: 'failed' | 'unassessed', error: PipelineError, provenance: Provenance): void {
    const e = PipelineErrorSchema.parse(error);
    this.transaction(() => {
      const snapshot = this.db.prepare('SELECT run_json FROM reanalysis_snapshots WHERE mail_id=?').get(id);
      if (snapshot) {
        const old = ProcessingRunViewSchema.parse(decode(snapshot.run_json));
        if (!old.risk || !old.provenance) throw new Error('Invalid saved assessment.');
        // Keep the cumulative attempt count and report the latest failure separately.
        this.db.prepare(`
          UPDATE processing_runs SET status='completed', extraction_json=?, risk_json=?, risk_level=?,
            started_at=?, finished_at=?, ${provenanceColumns},
            error_stage=?, error_code=?, error_message=?, error_retryable=? WHERE mail_id=?
        `).run(JSON.stringify(old.extraction), JSON.stringify(old.risk), old.risk.level,
          old.startedAt, old.finishedAt, ...provenanceValues(old.provenance),
          e.stage, e.code, e.message, Number(e.retryable), id);
        this.db.prepare('DELETE FROM reanalysis_snapshots WHERE mail_id=?').run(id);
        return;
      }
      this.clearGraph(id);
      this.db.prepare(`
        UPDATE processing_runs SET status=?, risk_json=NULL, risk_level=NULL, finished_at=?,
          error_stage=?, error_code=?, error_message=?, error_retryable=?, ${provenanceColumns}
        WHERE mail_id=?
      `).run(status, new Date().toISOString(), e.stage, e.code, e.message, Number(e.retryable),
        ...provenanceValues(provenance), id);
    });
  }

  saveFailure(id: string, error: PipelineError, provenance: Provenance): void {
    this.finishWithoutRisk(id, 'failed', error, provenance);
  }

  saveUnassessed(id: string, error: PipelineError, provenance: Provenance): void {
    this.finishWithoutRisk(id, 'unassessed', error, provenance);
  }

  private entities(id?: string) {
    return this.db.prepare(`
      SELECT e.id, e.mail_id AS mailId, local_id AS localId, type, label,
             normalized_value AS normalizedValue, canonical_key AS canonicalKey, evidence
      FROM entities e JOIN processing_runs r ON e.mail_id=r.mail_id
      WHERE r.status='completed' AND (? IS NULL OR e.mail_id=?) ORDER BY e.rowid
    `).all(id ?? null, id ?? null);
  }

  private relationships(id?: string) {
    return this.db.prepare(`
      SELECT rel.id, rel.mail_id AS mailId, source_entity_id AS sourceEntityId,
             target_entity_id AS targetEntityId, type, evidence
      FROM relationships rel JOIN processing_runs r ON rel.mail_id=r.mail_id
      WHERE r.status='completed' AND (? IS NULL OR rel.mail_id=?) ORDER BY rel.rowid
    `).all(id ?? null, id ?? null);
  }

  listAllEntities() {
    return graphEntities.parse(this.entities());
  }

  listAllRelationships() {
    return StoredRelationshipSchema.array().parse(this.relationships());
  }
}

export function createStorage(databasePath: string): StorageRepo & Pick<SqliteStorage, 'requeueRateLimitedSeeds'> {
  return new SqliteStorage(new DatabaseSync(databasePath));
}
