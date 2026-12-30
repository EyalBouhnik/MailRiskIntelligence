/**
 * FROZEN CONTRACT - architect-owned. Do not edit without coordination.
 *
 * HTTP transport DTOs. The server validates every response against these in tests;
 * the client derives its types from them. If a field is not here, the client cannot
 * rely on it.
 */
import { z } from 'zod';
import { IsoTimestampSchema } from './common.js';
import { CanonicalMailSchema } from './mail.js';
import { ExtractionResultSchema } from './extraction.js';
import { RiskLevelSchema, RiskAssessmentSchema } from './risk.js';
import {
  LlmModeSchema,
  PipelineErrorSchema,
  ProcessingStatusSchema,
  ProvenanceSchema,
  StoredEntitySchema,
  StoredRelationshipSchema,
} from './processing.js';
import { MAX_PASTE_CHARS } from './limits.js';

/* ------------------------------------------------------------------ *
 * GET /api/health
 * ------------------------------------------------------------------ */

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  contractVersion: z.string(),
  llm: z.object({
    /** True when a usable provider configuration exists. Never exposes the key. */
    configured: z.boolean(),
    mode: LlmModeSchema,
    provider: z.string().nullable(),
    model: z.string().nullable(),
  }),
  storage: z.object({
    mailCount: z.number().int().nonnegative(),
    seeded: z.boolean(),
  }),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/* ------------------------------------------------------------------ *
 * GET /api/mails
 * ------------------------------------------------------------------ */

export const MailSummarySchema = z.object({
  id: z.string(),
  sender: z.string().nullable(),
  subject: z.string().nullable(),
  sentAt: IsoTimestampSchema.nullable(),
  receivedAt: IsoTimestampSchema,
  status: ProcessingStatusSchema,
  /** Null unless status is `completed`. Never defaulted to "none". */
  riskLevel: RiskLevelSchema.nullable(),
  riskTags: z.array(z.string()),
  attachmentCount: z.number().int().nonnegative(),
  /** Drives the "replayed fixture" badge in the UI. Null before processing. */
  provenanceMode: LlmModeSchema.nullable(),
});
export type MailSummary = z.infer<typeof MailSummarySchema>;

export const MailListResponseSchema = z.object({
  mails: z.array(MailSummarySchema),
  /** True while any mail is non-terminal; the client polls only while true. */
  processing: z.boolean(),
});
export type MailListResponse = z.infer<typeof MailListResponseSchema>;

/* ------------------------------------------------------------------ *
 * GET /api/mails/:id
 * ------------------------------------------------------------------ */

export const ProcessingRunViewSchema = z.object({
  status: ProcessingStatusSchema,
  /** Survives an Agent B failure: a valid extraction is never discarded. */
  extraction: ExtractionResultSchema.nullable(),
  risk: RiskAssessmentSchema.nullable(),
  entities: z.array(StoredEntitySchema),
  relationships: z.array(StoredRelationshipSchema),
  error: PipelineErrorSchema.nullable(),
  provenance: ProvenanceSchema.nullable(),
  startedAt: IsoTimestampSchema.nullable(),
  finishedAt: IsoTimestampSchema.nullable(),
  attempts: z.number().int().nonnegative(),
});
export type ProcessingRunView = z.infer<typeof ProcessingRunViewSchema>;

export const MailDetailResponseSchema = z.object({
  mail: CanonicalMailSchema,
  run: ProcessingRunViewSchema,
  /** Only while an explicitly requested replacement is in progress. */
  previousRun: ProcessingRunViewSchema.optional(),
});
export type MailDetailResponse = z.infer<typeof MailDetailResponseSchema>;

/* ------------------------------------------------------------------ *
 * POST /api/mails  (paste variant; the upload variant is multipart)
 * ------------------------------------------------------------------ */

export const CreateMailPasteRequestSchema = z.object({
  source: z.literal('paste'),
  text: z.string().min(1).max(MAX_PASTE_CHARS),
});
export type CreateMailPasteRequest = z.infer<typeof CreateMailPasteRequestSchema>;

/** 202 Accepted, from both the paste and the upload variant, and from retry. */
export const CreateMailResponseSchema = z.object({
  id: z.string(),
  status: ProcessingStatusSchema,
});
export type CreateMailResponse = z.infer<typeof CreateMailResponseSchema>;

/* ------------------------------------------------------------------ *
 * Route table - the single source of truth for client and server
 * ------------------------------------------------------------------ */

export const API_ROUTES = {
  health: '/api/health',
  mails: '/api/mails',
  mail: (id: string) => `/api/mails/${encodeURIComponent(id)}`,
  reanalyze: (id: string) => `/api/mails/${encodeURIComponent(id)}/reanalyze`,
  retry: (id: string) => `/api/mails/${encodeURIComponent(id)}/retry`,
  graph: '/api/graph',
} as const;
