/**
 * FROZEN INTERFACE - architect-owned. Implemented by BE-2.
 *
 * One operation: given a system instruction and an untrusted user payload, return
 * raw text that is expected to be JSON. Parsing, salvage and validation happen in
 * the agent layer, never here - a provider is a transport, not a validator.
 */
import type { LlmMode } from '@mri/contracts';

export interface LlmRequest {
  /** Trusted instruction. Never contains mail content. */
  system: string;
  /** Untrusted mail/extraction content, already delimited by the agent layer. */
  user: string;
  /** Logical operation name, used for fixture lookup and logging. */
  operation: 'extraction' | 'assessment';
  /** Stable hash of the exact content, used as the fixture key. */
  fixtureKey: string;
}

export interface LlmResponse {
  text: string;
  mode: LlmMode;
  provider: string | null;
  model: string | null;
}

/** Error categories that decide retry behaviour. Only `transient` is ever retried. */
export type LlmErrorKind =
  | 'transient' // network blip, 5xx, timeout, rate limit -> retry once
  | 'auth' // bad or missing credentials -> never retry
  | 'model_unavailable' // unknown/retired model id -> never retry
  | 'invalid_request' // our own request was rejected -> never retry
  | 'response_too_large' // exceeded LLM_MAX_RESPONSE_BYTES -> never retry
  | 'fixture_miss' // fixture mode has no recording for this content -> never retry
  | 'not_configured'; // no provider configured at all -> never retry

export class LlmError extends Error {
  constructor(
    readonly kind: LlmErrorKind,
    message: string,
    readonly retryAfterMs: number | null = null,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'LlmError';
  }

  get retryable(): boolean {
    return this.kind === 'transient';
  }
}

export interface LlmProvider {
  readonly name: string;
  readonly model: string | null;
  readonly mode: LlmMode;
  /** False when no usable configuration exists; the pipeline then goes `unassessed`. */
  readonly configured: boolean;

  /** Throws LlmError on any failure. Must honour LLM_REQUEST_TIMEOUT_MS. */
  complete(request: LlmRequest, signal: AbortSignal): Promise<LlmResponse>;
}
