/**
 * FROZEN CONTRACT - architect-owned. Do not edit without coordination.
 */
import { z } from 'zod';

/** Bumped only when a persisted payload shape changes. Stored on every run. */
export const CONTRACT_VERSION = '1.0.0';

/**
 * Stable machine-readable error codes. `message` is always user-safe: it must
 * never contain provider payloads, API keys, stack traces or raw mail content.
 */
export const ErrorCodeSchema = z.enum([
  'validation_error',
  'unsupported_media_type',
  'payload_too_large',
  'empty_input',
  'not_found',
  'conflict',
  'llm_unavailable',
  'internal_error',
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ApiErrorBodySchema = z.object({
  code: ErrorCodeSchema,
  message: z.string(),
  retryable: z.boolean(),
  /** Optional field-level validation detail. Never includes mail content. */
  details: z.array(z.string()).optional(),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBodySchema>;

/** Every non-2xx response from the API has exactly this shape. */
export const ApiErrorSchema = z.object({ error: ApiErrorBodySchema });
export type ApiError = z.infer<typeof ApiErrorSchema>;

/** Canonical HTTP status for each error code. Used by the API error handler. */
export const ERROR_CODE_STATUS: Record<ErrorCode, number> = {
  validation_error: 400,
  empty_input: 400,
  unsupported_media_type: 415,
  payload_too_large: 413,
  not_found: 404,
  conflict: 409,
  llm_unavailable: 503,
  internal_error: 500,
};

/** ISO-8601 timestamp string. Stored and transported as a string, never a Date. */
export const IsoTimestampSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/,
    'must be an ISO-8601 timestamp',
  );
