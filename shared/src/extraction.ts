/**
 * FROZEN CONTRACT - architect-owned. Do not edit without coordination.
 *
 * Agent A (Extraction Agent) output. Validated with this schema before Agent B
 * is allowed to run. A valid extraction is persisted even if Agent B later fails.
 *
 * Facts preserve the wording that justifies them (`evidence`) so Agent B can
 * reason about suspicious phrasing without re-reading the raw mail, and so the
 * UI can show the user where a conclusion came from.
 */
import { z } from 'zod';
import { IsoTimestampSchema } from './common.js';

export const FactKindSchema = z.enum([
  'amount',
  'date',
  'account',
  'reference',
  'request',
  'claim',
  'contact',
  'other',
]);
export type FactKind = z.infer<typeof FactKindSchema>;

export const FactSchema = z.object({
  kind: FactKindSchema,
  value: z.string().min(1).max(500),
  /** Verbatim excerpt from the source supporting this fact, or null. */
  evidence: z.string().max(1000).nullable(),
});
export type Fact = z.infer<typeof FactSchema>;

export const AttachmentFactsSchema = z.object({
  filename: z.string().min(1).max(255),
  summary: z.string().max(2000).nullable(),
  facts: z.array(FactSchema).max(50),
});
export type AttachmentFacts = z.infer<typeof AttachmentFactsSchema>;

export const ExtractionResultSchema = z.object({
  /** Echoed from the mail where stated; null when the source had none. */
  sender: z.string().max(320).nullable(),
  recipients: z.array(z.string().max(320)).max(50),
  sentAt: IsoTimestampSchema.nullable(),
  subject: z.string().max(998).nullable(),
  summary: z.string().min(1).max(2000),
  facts: z.array(FactSchema).max(60),
  attachmentFacts: z.array(AttachmentFactsSchema).max(10),
});
export type ExtractionResult = z.infer<typeof ExtractionResultSchema>;
