/**
 * FROZEN CONTRACT - architect-owned. Do not edit without coordination.
 *
 * Processing lifecycle for one mail. There is exactly ONE processing run per mail
 * (1:1); a retry overwrites it in place inside a single transaction.
 */
import { z } from 'zod';
import { IsoTimestampSchema } from './common.js';

/**
 * `unassessed` is a distinct terminal state, NOT a kind of failure and NOT a risk
 * level. It means: the item was ingested and stored correctly, but no AI assessment
 * exists (no key configured, provider unavailable, or fixture mode had no recording
 * for this mail). A mail in this state must never render as risk level "none".
 */
export const ProcessingStatusSchema = z.enum([
  'queued',
  'extracting',
  'assessing',
  'completed',
  'failed',
  'unassessed',
]);
export type ProcessingStatus = z.infer<typeof ProcessingStatusSchema>;

export const TERMINAL_STATUSES: readonly ProcessingStatus[] = [
  'completed',
  'failed',
  'unassessed',
];

export const IN_FLIGHT_STATUSES: readonly ProcessingStatus[] = ['extracting', 'assessing'];

export function isTerminalStatus(status: ProcessingStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export const ProcessingStageSchema = z.enum([
  'ingestion',
  'extraction',
  'assessment',
  'persistence',
]);
export type ProcessingStage = z.infer<typeof ProcessingStageSchema>;

/**
 * How a stored result was produced.
 * - `llm`      : a live provider call.
 * - `fixture`  : replayed from a recorded response. Must be surfaced in the UI.
 * - `unavailable`: no assessment was produced.
 */
export const LlmModeSchema = z.enum(['llm', 'fixture', 'unavailable']);
export type LlmMode = z.infer<typeof LlmModeSchema>;

export const ProvenanceSchema = z.object({
  mode: LlmModeSchema,
  provider: z.string().max(64).nullable(),
  model: z.string().max(128).nullable(),
  promptVersion: z.string().max(32),
  contractVersion: z.string().max(32),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;

export const PipelineErrorSchema = z.object({
  stage: ProcessingStageSchema,
  /** Stable machine code, e.g. "llm_timeout", "invalid_model_output", "fixture_miss". */
  code: z.string().max(64),
  /** User-safe. Never contains provider payloads, keys or raw mail content. */
  message: z.string().max(500),
  retryable: z.boolean(),
});
export type PipelineError = z.infer<typeof PipelineErrorSchema>;

/** Stored entity: Agent B's entity plus storage identity and the aggregation key. */
export const StoredEntitySchema = z.object({
  id: z.string().min(1).max(64),
  mailId: z.string().min(1).max(64),
  localId: z.string().max(32),
  type: z.string().max(32),
  label: z.string().max(200),
  normalizedValue: z.string().max(200).nullable(),
  /** Null means "never aggregate this node across mails". See CANONICAL KEY RULES. */
  canonicalKey: z.string().max(260).nullable(),
  evidence: z.string().max(1000).nullable(),
});
export type StoredEntity = z.infer<typeof StoredEntitySchema>;

/** Stored relationship: endpoints are resolved row ids, so edges can never dangle. */
export const StoredRelationshipSchema = z.object({
  id: z.string().min(1).max(64),
  mailId: z.string().min(1).max(64),
  sourceEntityId: z.string().min(1).max(64),
  targetEntityId: z.string().min(1).max(64),
  type: z.string().max(48),
  evidence: z.string().max(1000).nullable(),
});
export type StoredRelationship = z.infer<typeof StoredRelationshipSchema>;

export const ProcessingTimestampsSchema = z.object({
  startedAt: IsoTimestampSchema.nullable(),
  finishedAt: IsoTimestampSchema.nullable(),
});
export type ProcessingTimestamps = z.infer<typeof ProcessingTimestampsSchema>;
