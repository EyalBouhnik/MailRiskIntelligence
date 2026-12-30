/**
 * OWNER: BE-2 (orchestration).
 *
 * State machine:
 *   queued -> extracting -> assessing -> completed
 *                    |            |
 *                    |            +-> failed      (B invalid/unrecoverable; A PRESERVED)
 *                    +----------------> failed    (A invalid/unrecoverable)
 *   queued -> unassessed                          (provider not configured, or fixture miss)
 *
 * Single worker at PIPELINE_CONCURRENCY (1). Single retry policy capped at
 * LLM_MAX_RETRIES (1) per stage, only for transient LlmErrors or invalid model output.
 */
import {
  CONTRACT_VERSION,
  LLM_MAX_RETRIES,
  LLM_MAX_RETRY_AFTER_MS,
  LLM_REQUEST_TIMEOUT_MS,
  type LlmMode,
  type PipelineError,
  type ProcessingStage,
  type Provenance,
} from '@mri/contracts';
import {
  LlmError,
  type LlmProvider,
  type Pipeline,
  type PipelineRunner,
  type StorageRepo,
} from '../ports/index.js';
import {
  InvalidModelOutputError,
  PROMPT_VERSION,
  executeExtractionAgent,
  executeRiskAgent,
} from '../agents/index.js';
import { JsonGenerationError, OpenAICompatProvider } from '../llm/openaiCompat.js';
import { ProviderRejection } from '../llm/providerRejection.js';
import { RateLimitError } from '../llm/rateLimitError.js';

export interface PipelineOptions {
  /** Minimum spacing between request starts on the single worker. */
  minIntervalMs?: number;
  /** Overrides LLM_MAX_RETRIES (defaults to frozen contract value: 1). */
  maxRetries?: number;
  /** Overrides LLM_REQUEST_TIMEOUT_MS per attempt (defaults to 30_000 ms). */
  requestTimeoutMs?: number;
  /** Overrides LLM_MAX_RETRY_AFTER_MS cap (defaults to 5_000 ms). */
  maxRetryAfterMs?: number;
  /** Injectable sleep for deterministic retry-delay tests. */
  sleepFn?: (ms: number, signal: AbortSignal) => Promise<void>;
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function buildProvenance(
  mode: LlmMode,
  providerName: string | null,
  model: string | null,
): Provenance {
  return {
    mode,
    provider: providerName,
    model,
    promptVersion: PROMPT_VERSION,
    contractVersion: CONTRACT_VERSION,
  };
}

function mapErrorToPipelineError(stage: ProcessingStage, error: unknown): PipelineError {
  if (error instanceof JsonGenerationError) {
    return { stage, code: 'invalid_model_output', message: error.message, retryable: true };
  }
  if (error instanceof LlmError) {
    switch (error.kind) {
      case 'transient': {
        const lower = error.message.toLowerCase();
        if (lower.includes('timed out')) {
          return {
            stage,
            code: 'llm_timeout',
            message: 'LLM request timed out. You can retry processing.',
            retryable: true,
          };
        }
        if (error instanceof RateLimitError || lower.includes('rate limit')) {
          return {
            stage,
            code: 'llm_rate_limited',
            message: error instanceof RateLimitError && error.resumeAt > Date.now()
              ? 'LLM rate limit reached. Retry after ' + new Date(error.resumeAt).toISOString() + '.'
              : 'LLM rate limit reached. Please retry shortly.',
            retryable: true,
          };
        }
        return {
          stage,
          code: 'llm_transient_error',
          message: 'LLM provider is temporarily unavailable. You can retry processing.',
          retryable: true,
        };
      }
      case 'auth':
        return {
          stage,
          code: 'llm_auth_error',
          message: 'LLM authentication failed. Check provider credentials.',
          retryable: false,
        };
      case 'model_unavailable':
        return {
          stage,
          code: 'llm_model_unavailable',
          message: 'Configured LLM model is unavailable.',
          retryable: false,
        };
      case 'invalid_request':
        return {
          stage,
          code: 'llm_invalid_request',
          message: error instanceof ProviderRejection ? error.message : 'LLM provider rejected the request.',
          retryable: false,
        };
      case 'response_too_large':
        return {
          stage,
          code: 'llm_response_too_large',
          message: 'LLM response exceeded the maximum allowed size.',
          retryable: false,
        };
      case 'fixture_miss':
        return {
          stage,
          code: 'fixture_miss',
          message: error.message,
          retryable: false,
        };
      case 'not_configured':
        return {
          stage,
          code: 'not_configured',
          message: error.message,
          retryable: false,
        };
    }
  }

  if (error instanceof InvalidModelOutputError) {
    return {
      stage,
      code: 'invalid_model_output',
      message: error.message,
      retryable: true,
    };
  }

  return {
    stage,
    code: 'internal_error',
    message: 'Unexpected error during processing.',
    retryable: false,
  };
}

function isRetryableError(error: unknown): boolean {
  if (error instanceof LlmError) return error.retryable;
  if (error instanceof InvalidModelOutputError) return true;
  return false;
}

function isUnassessedError(error: unknown): boolean {
  return error instanceof LlmError && (error.kind === 'fixture_miss' || error.kind === 'not_configured');
}

class MailPipeline implements Pipeline, PipelineRunner {
  private readonly maxRetries: number;
  private readonly requestTimeoutMs: number;
  private readonly maxRetryAfterMs: number;
  private readonly sleepFn: (ms: number, signal: AbortSignal) => Promise<void>;

  private readonly minIntervalMs: number;
  private nextRequestAt = 0;
  private running = false;
  private stopping = false;
  private busy = false;
  private pendingNotification = false;
  private drainPromise: Promise<void> | null = null;
  private shutdownController = new AbortController();

  constructor(
    private readonly storage: StorageRepo,
    private readonly provider: LlmProvider,
    options: PipelineOptions = {},
  ) {
    this.minIntervalMs = options.minIntervalMs ?? 0;
    this.maxRetries = options.maxRetries ?? LLM_MAX_RETRIES;
    this.requestTimeoutMs = options.requestTimeoutMs ?? LLM_REQUEST_TIMEOUT_MS;
    this.maxRetryAfterMs = options.maxRetryAfterMs ?? LLM_MAX_RETRY_AFTER_MS;
    this.sleepFn = options.sleepFn ?? defaultSleep;
  }

  start(): void {
    if (this.running) return;
    this.stopping = false;
    this.shutdownController = new AbortController();
    this.running = true;
    this.notify();
  }

  notify(): void {
    if (!this.running || this.stopping) return;
    if (this.drainPromise !== null) {
      this.pendingNotification = true;
      return;
    }
    this.drainPromise = this.drain().finally(() => {
      this.drainPromise = null;
    });
  }

  isBusy(): boolean {
    return this.busy;
  }

  async stop(): Promise<void> {
    this.running = false;
    this.stopping = true;
    this.shutdownController.abort();
    if (this.drainPromise !== null) {
      await this.drainPromise;
    }
  }

  private async drain(): Promise<void> {
    const failedInDrain = new Set<string>();

    while (this.running && !this.stopping) {
      this.pendingNotification = false;

      let claimable: string[];
      try {
        claimable = this.storage.claimableMailIds().filter((id) => !failedInDrain.has(id));
      } catch {
        console.error('[pipeline] failed to read queued messages');
        break;
      }

      if (claimable.length === 0) {
        if (this.pendingNotification) continue;
        break;
      }

      const mailId = claimable[0];
      this.busy = true;
      try {
        await this.processOne(mailId);
      } catch {
        failedInDrain.add(mailId);
        console.error('[pipeline] unexpected storage error processing message', mailId);
      } finally {
        this.busy = false;
      }
    }
  }

  private async runWithRetry<T>(fn: (provider: LlmProvider, signal: AbortSignal) => Promise<T>): Promise<T> {
    const maxAttempts = 1 + Math.max(0, this.maxRetries);
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      // Wait outside the request timeout. Both stages and subsequent mails share this gate.
      const waitMs = this.nextRequestAt - Date.now();
      if (waitMs > 120_000) {
        // Do not block the worker for hours or call the provider before its deadline.
        throw new RateLimitError(this.nextRequestAt, null);
      }
      if (waitMs > 0) await this.sleepFn(waitMs, this.shutdownController.signal);
      if (this.stopping || this.shutdownController.signal.aborted) {
        throw new LlmError('transient', 'LLM request was aborted.');
      }
      this.nextRequestAt = Date.now() + this.minIntervalMs;
      const attemptController = new AbortController();
      let timedOut = false;

      const onShutdownAbort = () => {
        attemptController.abort();
      };
      this.shutdownController.signal.addEventListener('abort', onShutdownAbort, { once: true });

      const timeoutHandle = setTimeout(() => {
        timedOut = true;
        attemptController.abort();
      }, this.requestTimeoutMs);

      try {
        const retryGeneration = lastError instanceof JsonGenerationError ||
          (lastError instanceof InvalidModelOutputError && lastError.stage === 'assessment' &&
            this.provider.name === 'groq' && this.provider.model === 'openai/gpt-oss-20b');
        const provider = retryGeneration && this.provider instanceof OpenAICompatProvider
          ? this.provider.forGenerationRetry()
          : this.provider;
        return await fn(provider, attemptController.signal);
      } catch (error) {
        // Normalize a pipeline-level timeout into a transient timeout LlmError.
        if (timedOut && !this.stopping) {
          lastError = new LlmError('transient', 'LLM request timed out.', null, { cause: error });
        } else {
          lastError = error;
        }

        // A final 429 must also slow down the next message, even when this one is out of retries.
        if (lastError instanceof RateLimitError) {
          this.nextRequestAt = Math.max(this.nextRequestAt, lastError.resumeAt);
        }

        const canRetry =
          attempt < maxAttempts &&
          !this.stopping &&
          !this.shutdownController.signal.aborted &&
          isRetryableError(lastError);

        if (!canRetry) {
          throw lastError;
        }

        if (lastError instanceof RateLimitError) continue;
        if (lastError instanceof LlmError && lastError.retryAfterMs !== null) {
          const delayMs = Math.min(Math.max(0, lastError.retryAfterMs), this.maxRetryAfterMs);
          if (delayMs > 0) {
            await this.sleepFn(delayMs, this.shutdownController.signal);
          }
        }
      } finally {
        clearTimeout(timeoutHandle);
        this.shutdownController.signal.removeEventListener('abort', onShutdownAbort);
      }
    }

    throw lastError;
  }

  async processOne(mailId: string): Promise<void> {
    const record = this.storage.getMail(mailId);
    if (!record) return;

    const unavailableProvenance = buildProvenance(
      'unavailable',
      this.provider.name,
      this.provider.model,
    );

    if (!this.provider.configured) {
      this.storage.markRunStarted(mailId, unavailableProvenance);
      this.storage.saveUnassessed(
        mailId,
        {
          stage: 'extraction',
          code: 'not_configured',
          message: 'No LLM provider is configured.',
          retryable: false,
        },
        unavailableProvenance,
      );
      return;
    }

    const initialProvenance = buildProvenance(
      this.provider.mode,
      this.provider.name,
      this.provider.model,
    );
    this.storage.markRunStarted(mailId, initialProvenance);

    // Stage 1: Agent A (Extraction)
    this.storage.setStatus(mailId, 'extracting');
    let extractionExecution;
    try {
      extractionExecution = await this.runWithRetry((provider, signal) =>
        executeExtractionAgent(provider, record.mail, signal),
      );
    } catch (error) {
      if (this.stopping && this.shutdownController.signal.aborted) {
        return;
      }
      const pipelineError = mapErrorToPipelineError('extraction', error);
      if (isUnassessedError(error)) {
        this.storage.saveUnassessed(mailId, pipelineError, unavailableProvenance);
      } else {
        this.storage.saveFailure(mailId, pipelineError, initialProvenance);
      }
      return;
    }

    // Persist valid extraction BEFORE running Agent B so a B failure preserves A.
    const extractionProvenance = buildProvenance(
      extractionExecution.mode,
      extractionExecution.provider ?? this.provider.name,
      extractionExecution.model ?? this.provider.model,
    );
    try {
      this.storage.saveExtraction(mailId, extractionExecution.result);
    } catch {
      this.storage.saveFailure(mailId, {
        stage: 'persistence',
        code: 'persistence_error',
        message: 'Failed to save extracted facts.',
        retryable: false,
      }, extractionProvenance);
      return;
    }

    // Stage 2: Agent B (Risk & Graph)
    this.storage.setStatus(mailId, 'assessing');
    let assessmentExecution;
    try {
      assessmentExecution = await this.runWithRetry((provider, signal) =>
        executeRiskAgent(provider, extractionExecution.result, signal),
      );
    } catch (error) {
      if (this.stopping && this.shutdownController.signal.aborted) {
        return;
      }
      const pipelineError = mapErrorToPipelineError('assessment', error);
      if (isUnassessedError(error)) {
        this.storage.saveUnassessed(mailId, pipelineError, unavailableProvenance);
      } else {
        this.storage.saveFailure(mailId, pipelineError, extractionProvenance);
      }
      return;
    }

    const finalProvenance = buildProvenance(
      assessmentExecution.mode,
      assessmentExecution.provider ?? extractionProvenance.provider,
      assessmentExecution.model ?? extractionProvenance.model,
    );

    try {
      this.storage.saveAssessment(mailId, assessmentExecution.result, finalProvenance);
    } catch {
      this.storage.saveFailure(
        mailId,
        {
          stage: 'persistence',
          code: 'persistence_error',
          message: 'Failed to save assessment results.',
          retryable: false,
        },
        finalProvenance,
      );
    }
  }
}

export function createPipeline(
  storage: StorageRepo,
  provider: LlmProvider,
  options?: PipelineOptions,
): Pipeline & PipelineRunner {
  return new MailPipeline(storage, provider, options);
}
