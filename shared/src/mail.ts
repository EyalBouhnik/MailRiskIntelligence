/**
 * FROZEN CONTRACT - architect-owned. Do not edit without coordination.
 *
 * The canonical mail item. Every ingestion path (seed JSON, pasted text, uploaded
 * .txt/.pdf/.eml) produces exactly this shape, and the pipeline knows nothing else.
 *
 * Absent metadata is `null` or an empty array. Ingestion NEVER invents a sender,
 * date or subject that was not present in the source.
 */
import { z } from 'zod';
import { IsoTimestampSchema } from './common.js';

export const MailSourceSchema = z.enum(['seed', 'paste', 'upload']);
export type MailSource = z.infer<typeof MailSourceSchema>;

export const AttachmentSchema = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.string().max(128).nullable(),
  /** Extracted plain text, or null when nothing could be extracted. */
  text: z.string().nullable(),
  /**
   * Honest, user-facing note when extraction was partial or impossible,
   * e.g. "no extractable text (likely a scanned PDF; OCR is not supported)".
   */
  extractionNote: z.string().max(300).nullable(),
});
export type Attachment = z.infer<typeof AttachmentSchema>;

export const CanonicalMailSchema = z.object({
  /** Seed mails keep their fixture id (E001..E010); others get a UUID. */
  id: z.string().min(1).max(64),
  source: MailSourceSchema,
  sender: z.string().max(320).nullable(),
  recipients: z.array(z.string().max(320)),
  /** Date stated by the source. Null when the source had none. */
  sentAt: IsoTimestampSchema.nullable(),
  subject: z.string().max(998).nullable(),
  /** Full original body as ingested. Never truncated in storage. */
  body: z.string(),
  attachments: z.array(AttachmentSchema),
  /** When this item entered our system. Always present. */
  receivedAt: IsoTimestampSchema,
  /** True when body or attachment text exceeded the model input limits. */
  truncated: z.boolean(),
});
export type CanonicalMail = z.infer<typeof CanonicalMailSchema>;

/** Shape of one entry in data/mock_mailbox_data.json. Seed-only. */
export const SeedMailSchema = z.object({
  id: z.string().min(1),
  from: z.string(),
  to: z.array(z.string()),
  date: z.string(),
  subject: z.string(),
  body: z.string(),
  attachments: z.array(
    z.object({
      filename: z.string(),
      extracted_text: z.string(),
    }),
  ),
});
export type SeedMail = z.infer<typeof SeedMailSchema>;

export const SeedFileSchema = z.object({ emails: z.array(SeedMailSchema) });
export type SeedFile = z.infer<typeof SeedFileSchema>;
