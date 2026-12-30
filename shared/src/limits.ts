/**
 * FROZEN CONTRACT - architect-owned. Do not edit without coordination.
 *
 * Hard limits shared by ingestion, the pipeline and the client. Every value here
 * is enforced server-side; the client uses the same numbers only to give early,
 * friendly feedback.
 */

/** Maximum accepted upload size, before any text extraction. */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

/** Maximum accepted length of pasted raw email text. */
export const MAX_PASTE_CHARS = 200_000;

/**
 * Body text handed to Agent A. Longer bodies are truncated and the mail is
 * flagged `truncated: true`; the full original body is still persisted and shown.
 */
export const MAX_BODY_CHARS_TO_MODEL = 12_000;

/** Per-attachment text handed to Agent A. Same truncation semantics as the body. */
export const MAX_ATTACHMENT_CHARS_TO_MODEL = 8_000;

/** Attachments considered per mail. Extra attachments are stored but not sent to the model. */
export const MAX_ATTACHMENTS_TO_MODEL = 5;

export const ALLOWED_UPLOAD_EXTENSIONS = ['.txt', '.pdf', '.eml'] as const;

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'text/plain',
  'application/pdf',
  'message/rfc822',
  'application/octet-stream',
] as const;

/** Client polls GET /api/mails at this interval while any mail is non-terminal. */
export const POLL_INTERVAL_MS = 2_000;

/** Per-LLM-request timeout. */
export const LLM_REQUEST_TIMEOUT_MS = 30_000;

/** Maximum bytes accepted from an LLM response body before giving up. */
export const LLM_MAX_RESPONSE_BYTES = 256 * 1024;

/** At most one retry, and only for transient or salvage-failed responses. */
export const LLM_MAX_RETRIES = 1;

/** Upper bound honoured when a provider returns Retry-After on a 429. */
export const LLM_MAX_RETRY_AFTER_MS = 5_000;

/** Pipeline worker concurrency. Deliberately 1 to stay inside free-tier rate limits. */
export const PIPELINE_CONCURRENCY = 1;

/**
 * An account value is only ever used as a cross-mail aggregation key when it has
 * at least this many digits after normalisation. Partial or masked values
 * ("ending 6621", "****9902") are NEVER merged - see CANONICAL KEY RULES in
 * docs/CONTRACT_FREEZE.md.
 */
export const MIN_FULL_ACCOUNT_DIGITS = 8;
