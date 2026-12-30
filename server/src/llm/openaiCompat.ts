/**
 * OWNER: BE-2. OpenAI-compatible HTTP transport covering Groq and Ollama.
 *
 * Pure transport: executes exactly ONE fetch call per complete() invocation.
 * No hidden nested retries; the pipeline owns the single retry policy.
 * Never logs or throws raw provider payloads, API keys, or mail content.
 */
import {
  LLM_MAX_RESPONSE_BYTES,
  LLM_MAX_RETRY_AFTER_MS,
  LLM_REQUEST_TIMEOUT_MS,
} from '@mri/contracts';
import type { LlmProvider, LlmRequest, LlmResponse } from '../ports/index.js';
import { LlmError } from '../ports/index.js';
import { assessmentFormat } from './assessmentFormat.js';
import { ProviderRejection } from './providerRejection.js';
import { RateLimitError } from './rateLimitError.js';

export interface OpenAICompatProviderOptions {
  name: string;
  baseUrl: string;
  model: string;
  apiKey?: string | null;
  timeoutMs?: number;
  maxResponseBytes?: number;
  maxRetryAfterMs?: number;
  /** Request structured output when supported, otherwise JSON object mode. */
  jsonMode?: boolean;
  /** Injectable fetch implementation for deterministic offline tests. */
  fetchFn?: typeof fetch;
}

const MODEL_UNAVAILABLE_CODES = new Set([
  'model_not_found',
  'model_decommissioned',
]);

/**
 * Parses Retry-After header (delta-seconds or HTTP-date), clamped to [0, maxMs].
 * Returns null if absent, unparseable, or negative.
 */
export function parseRetryAfterMs(headerValue: string | null, maxMs: number): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (trimmed.length === 0) return null;

  const numeric = Number(trimmed);
  if (Number.isFinite(numeric)) {
    if (numeric < 0) return null;
    return Math.min(Math.round(numeric * 1000), maxMs);
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isNaN(parsedDate)) return null;
  const deltaMs = parsedDate - Date.now();
  if (deltaMs < 0) return 0;
  return Math.min(deltaMs, maxMs);
}

/**
 * Reads a Response body up to maxBytes, aborting/cancelling if the limit is exceeded.
 */
async function readBodyWithLimit(response: Response, maxBytes: number): Promise<string> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      try {
        await response.body?.cancel();
      } catch {
        // Best-effort cancellation.
      }
      throw new LlmError('response_too_large', 'LLM response exceeded maximum allowed size.');
    }
  }

  if (!response.body) {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > maxBytes) {
      throw new LlmError('response_too_large', 'LLM response exceeded maximum allowed size.');
    }
    return new TextDecoder('utf-8').decode(buffer);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Best-effort cancellation.
        }
        throw new LlmError('response_too_large', 'LLM response exceeded maximum allowed size.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(combined);
}

/**
 * Inspects only the machine error code inside an error JSON body to detect
 * retired/missing models returned as HTTP 400. Never returns raw message text.
 */
async function tryExtractErrorCode(response: Response): Promise<string | null> {
  try {
    const raw = await readBodyWithLimit(response, 16 * 1024);
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return null;
    const errObj = (parsed as Record<string, unknown>).error;
    if (typeof errObj !== 'object' || errObj === null) return null;
    const code = (errObj as Record<string, unknown>).code;
    return typeof code === 'string' ? code : null;
  } catch {
    return null;
  }
}

// Groq rejected generated JSON before it could reach our normal response parser.
export class JsonGenerationError extends LlmError {
  constructor() {
    super('transient', 'Groq could not validate the generated JSON (HTTP 400).');
  }
}

export class OpenAICompatProvider implements LlmProvider {
  readonly name: string;
  readonly model: string;
  readonly mode = 'llm' as const;
  readonly configured = true;

  private readonly endpointUrl: string;
  private readonly apiKey: string | null;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;
  private readonly maxRetryAfterMs: number;
  private readonly jsonMode: boolean;
  private readonly fetchFn: typeof fetch;

  constructor(options: OpenAICompatProviderOptions) {
    this.name = options.name;
    this.model = options.model;
    this.endpointUrl = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const trimmedKey = options.apiKey?.trim() ?? '';
    this.apiKey = trimmedKey.length > 0 ? trimmedKey : null;
    this.timeoutMs = options.timeoutMs ?? LLM_REQUEST_TIMEOUT_MS;
    this.maxResponseBytes = options.maxResponseBytes ?? LLM_MAX_RESPONSE_BYTES;
    this.maxRetryAfterMs = options.maxRetryAfterMs ?? LLM_MAX_RETRY_AFTER_MS;
    this.jsonMode = options.jsonMode ?? true;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  // A retry is scoped to a single stage. Never mutate the default provider.
  forGenerationRetry(): LlmProvider {
    return {
      name: this.name, model: this.model, mode: this.mode, configured: this.configured,
      complete: (request, signal) => this.send(request, signal, true),
    };
  }

  complete(request: LlmRequest, signal: AbortSignal): Promise<LlmResponse> {
    return this.send(request, signal, false);
  }

  private async send(request: LlmRequest, signal: AbortSignal, retry: boolean): Promise<LlmResponse> {
    if (signal.aborted) {
      throw new LlmError('transient', 'LLM request was aborted.');
    }

    const controller = new AbortController();
    let timedOut = false;

    const onCallerAbort = () => {
      controller.abort();
    };
    signal.addEventListener('abort', onCallerAbort, { once: true });

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (this.apiKey !== null) {
        headers.Authorization = `Bearer ${this.apiKey}`;
      }

      const strictAssessment = this.jsonMode && request.operation === 'assessment' &&
        this.name === 'groq' && this.model === 'openai/gpt-oss-20b';
      const compact = strictAssessment && retry;
      const system = compact
        ? request.system + ' Keep the assessment concise. Use at most 8 key entities and 8 edges. Use short verbatim evidence or null. Write a two-sentence rationale.'
        : request.system;
      const payload: Record<string, unknown> = {
        model: this.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: request.user },
        ],
        temperature: 0,
      };
      if (compact) payload.reasoning_effort = 'low';
      if (strictAssessment || (this.jsonMode && !retry)) {
        payload.response_format = strictAssessment ? assessmentFormat : { type: 'json_object' };
      }

      let response: Response;
      try {
        response = await this.fetchFn(this.endpointUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } catch (error) {
        if (timedOut) {
          throw new LlmError('transient', 'LLM request timed out.', null, { cause: error });
        }
        if (signal.aborted) {
          throw new LlmError('transient', 'LLM request was aborted.', null, { cause: error });
        }
        throw new LlmError('transient', 'Network error communicating with LLM provider.', null, {
          cause: error,
        });
      }

      if (!response.ok) {
        await this.throwForHttpError(response);
      }

      let rawBody: string;
      try {
        rawBody = await readBodyWithLimit(response, this.maxResponseBytes);
      } catch (error) {
        if (error instanceof LlmError) throw error;
        if (timedOut) {
          throw new LlmError('transient', 'LLM request timed out.', null, { cause: error });
        }
        if (signal.aborted) {
          throw new LlmError('transient', 'LLM request was aborted.', null, { cause: error });
        }
        throw new LlmError('transient', 'Failed to read LLM response body.', null, {
          cause: error,
        });
      }

      let envelope: unknown;
      try {
        envelope = JSON.parse(rawBody);
      } catch (error) {
        throw new LlmError('transient', 'LLM provider returned an unreadable response envelope.', null, {
          cause: error,
        });
      }

      const content = extractAssistantContent(envelope);
      if (content === null) {
        throw new LlmError('transient', 'LLM provider response did not include message content.');
      }

      const responseModel = extractResponseModel(envelope) ?? this.model;
      return {
        text: content,
        mode: 'llm',
        provider: this.name,
        model: responseModel,
      };
    } finally {
      clearTimeout(timeoutHandle);
      signal.removeEventListener('abort', onCallerAbort);
    }
  }

  private async throwForHttpError(response: Response): Promise<never> {
    const { status } = response;
    const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'), this.maxRetryAfterMs);

    const releaseBody = async () => {
      try {
        await response.body?.cancel();
      } catch {
        // Best-effort cleanup to avoid leaking HTTP connections.
      }
    };

    if (status === 401 || status === 403) {
      await releaseBody();
      throw new LlmError('auth', 'LLM authentication failed. Check provider credentials.');
    }
    if (status === 404) {
      await releaseBody();
      throw new LlmError('model_unavailable', 'Configured LLM model is unavailable.');
    }
    if (status === 429) {
      await releaseBody();
      const hint = parseRetryAfterMs(response.headers.get('retry-after'), 86_400_000);
      const cooldown = hint && hint > 0 ? hint + 1000 : 60_000;
      throw new RateLimitError(Date.now() + cooldown, retryAfterMs);
    }
    if (status >= 500) {
      await releaseBody();
      throw new LlmError('transient', 'LLM provider is temporarily unavailable.', retryAfterMs);
    }

    const errorCode = await tryExtractErrorCode(response);
    await releaseBody();
    if (errorCode !== null && MODEL_UNAVAILABLE_CODES.has(errorCode)) {
      throw new LlmError('model_unavailable', 'Configured LLM model is unavailable.');
    }

    if (this.name === 'groq' && status === 400 && errorCode === 'json_validate_failed') {
      throw new JsonGenerationError();
    }
    throw new ProviderRejection(status, errorCode);
  }
}

function extractAssistantContent(envelope: unknown): string | null {
  if (typeof envelope !== 'object' || envelope === null) return null;
  const choices = (envelope as Record<string, unknown>).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first = choices[0];
  if (typeof first !== 'object' || first === null) return null;
  const message = (first as Record<string, unknown>).message;
  if (typeof message !== 'object' || message === null) return null;
  const content = (message as Record<string, unknown>).content;
  return typeof content === 'string' ? content : null;
}

function extractResponseModel(envelope: unknown): string | null {
  if (typeof envelope !== 'object' || envelope === null) return null;
  const model = (envelope as Record<string, unknown>).model;
  return typeof model === 'string' && model.length > 0 ? model : null;
}
