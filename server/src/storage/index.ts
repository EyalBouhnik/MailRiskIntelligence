/**
 * OWNER: BE-1 (storage). Replace this file wholesale.
 *
 * PHASE 0 STUB - no storage logic. Construction succeeds and the four methods
 * needed for the process to boot are harmless no-ops; everything else throws so a
 * missing implementation can never be mistaken for working behaviour.
 *
 * Implement against server/schema.sql using `node:sqlite` (DatabaseSync), which is
 * built into Node >= 22.5 and needs no native build. Keep every method synchronous.
 */
import type { StorageRepo } from '../ports/index.js';
import type {
  CanonicalMail,
  Entity,
  ExtractionResult,
  MailSummary,
  PipelineError,
  ProcessingStatus,
  Provenance,
  Relationship,
  RiskAssessment,
} from '@mri/contracts';
import type { MailRecord } from '../ports/storage.port.js';

const stubbed = (method: string): never => {
  throw new Error(`NOT_IMPLEMENTED: StorageRepo.${method} (owner: BE-1)`);
};

class StubStorage implements StorageRepo {
  migrate(): void {
    // no-op until BE-1 applies schema.sql
  }

  countMails(): number {
    return 0;
  }

  hasActiveRuns(): boolean {
    return false;
  }

  close(): void {
    // no-op
  }

  insertMail(_mail: CanonicalMail): boolean {
    return stubbed('insertMail');
  }

  getMail(_id: string): MailRecord | null {
    return stubbed('getMail');
  }

  listMailSummaries(): MailSummary[] {
    return stubbed('listMailSummaries');
  }

  getStatus(_id: string): ProcessingStatus | null {
    return stubbed('getStatus');
  }

  claimableMailIds(): string[] {
    return stubbed('claimableMailIds');
  }

  setStatus(_id: string, _status: ProcessingStatus): void {
    stubbed('setStatus');
  }

  markRunStarted(_id: string, _provenance: Provenance): void {
    stubbed('markRunStarted');
  }

  saveExtraction(_id: string, _extraction: ExtractionResult): void {
    stubbed('saveExtraction');
  }

  saveAssessment(_id: string, _assessment: RiskAssessment, _provenance: Provenance): void {
    stubbed('saveAssessment');
  }

  saveFailure(_id: string, _error: PipelineError, _provenance: Provenance): void {
    stubbed('saveFailure');
  }

  saveUnassessed(_id: string, _error: PipelineError, _provenance: Provenance): void {
    stubbed('saveUnassessed');
  }

  requeueInterruptedRuns(): number {
    return 0;
  }

  listAllEntities(): Array<Entity & { id: string; mailId: string; canonicalKey: string | null }> {
    return stubbed('listAllEntities');
  }

  listAllRelationships(): Array<
    Omit<Relationship, 'sourceId' | 'targetId'> & {
      id: string;
      mailId: string;
      sourceEntityId: string;
      targetEntityId: string;
    }
  > {
    return stubbed('listAllRelationships');
  }
}

export function createStorage(_databasePath: string): StorageRepo {
  return new StubStorage();
}
