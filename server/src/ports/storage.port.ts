/**
 * FROZEN INTERFACE - architect-owned. Implemented by BE-1, consumed by BE-2 and the API.
 *
 * All methods are synchronous because node:sqlite is synchronous. Keep it that way:
 * it removes a whole class of interleaving bugs in the worker.
 */
import type {
  CanonicalMail,
  Entity,
  ExtractionResult,
  MailSummary,
  PipelineError,
  ProcessingRunView,
  ProcessingStatus,
  Provenance,
  Relationship,
  RiskAssessment,
} from '@mri/contracts';

export interface MailRecord {
  mail: CanonicalMail;
  run: ProcessingRunView;
  previousRun?: ProcessingRunView;
}

export interface StorageRepo {
  /** Applies schema.sql. Idempotent. */
  migrate(): void;

  /**
   * Inserts a mail and its `queued` run. Returns false without writing when the id
   * already exists - this is what makes seeding idempotent across restarts.
   */
  insertMail(mail: CanonicalMail): boolean;

  getMail(id: string): MailRecord | null;

  /** Inbox listing, sorted by sentAt DESC with nulls last, then receivedAt DESC. */
  listMailSummaries(): MailSummary[];

  countMails(): number;

  /** True when any run is in a non-terminal status. Drives the client poll flag. */
  hasActiveRuns(): boolean;

  getStatus(id: string): ProcessingStatus | null;

  /** Ids of mails waiting to be processed, oldest first. */
  claimableMailIds(): string[];

  /** Atomically preserve a completed run and enqueue its replacement. */
  queueReanalysis(id: string): void;

  setStatus(id: string, status: ProcessingStatus): void;

  /** Marks a run as started and increments `attempts`. */
  markRunStarted(id: string, provenance: Provenance): void;

  /**
   * Persists a valid Agent A result. Called before Agent B runs so that a later
   * Agent B failure still leaves the extraction visible.
   */
  saveExtraction(id: string, extraction: ExtractionResult): void;

  /**
   * Persists Agent B's result and replaces this mail's graph rows in ONE
   * transaction: delete existing entities/relationships, insert the new entities,
   * then insert relationships against the resolved entity row ids. Sets status
   * `completed`. Throws without partial writes if any edge fails to resolve.
   */
  saveAssessment(
    id: string,
    assessment: RiskAssessment,
    provenance: Provenance,
  ): void;

  /** Terminal failure. Keeps any previously stored extraction intact. */
  saveFailure(id: string, error: PipelineError, provenance: Provenance): void;

  /** Terminal `unassessed`. Keeps any previously stored extraction intact. */
  saveUnassessed(id: string, error: PipelineError, provenance: Provenance): void;

  /**
   * Boot recovery: any run left `extracting` or `assessing` by a crash goes back to
   * `queued`. Returns how many rows were reset.
   */
  requeueInterruptedRuns(): number;

  /** All entities from completed runs, for graph aggregation. */
  listAllEntities(): Array<Entity & { id: string; mailId: string; canonicalKey: string | null }>;

  /** All relationships from completed runs, with resolved endpoint row ids. */
  listAllRelationships(): Array<
    Omit<Relationship, 'sourceId' | 'targetId'> & {
      id: string;
      mailId: string;
      sourceEntityId: string;
      targetEntityId: string;
    }
  >;

  close(): void;
}
