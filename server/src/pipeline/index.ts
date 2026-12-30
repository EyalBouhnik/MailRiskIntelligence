/**
 * OWNER: BE-2 (orchestration). Replace this file wholesale.
 *
 * PHASE 0 STUB - starts and stops cleanly, processes nothing.
 *
 * Required state machine:
 *   queued -> extracting -> assessing -> completed
 *                    |            |
 *                    |            +-> failed      (B invalid/unrecoverable; A PRESERVED)
 *                    +----------------> failed    (A invalid/unrecoverable)
 *   queued -> unassessed                          (provider not configured, or fixture miss)
 *
 * Rules:
 *  - Persist a valid extraction BEFORE calling Agent B, so a B failure never loses it.
 *  - At most LLM_MAX_RETRIES retry, only for LlmError.retryable (kind 'transient') or a
 *    single invalid-output response. Never retry auth, model_unavailable,
 *    invalid_request, fixture_miss or not_configured.
 *  - Honour Retry-After up to LLM_MAX_RETRY_AFTER_MS.
 *  - Concurrency is PIPELINE_CONCURRENCY (1).
 *  - `unassessed` is terminal and is NOT risk level "none".
 */
import type { Pipeline, PipelineRunner, LlmProvider, StorageRepo } from '../ports/index.js';

class StubPipeline implements Pipeline, PipelineRunner {
  start(): void {
    // no-op until BE-2 implements the worker
  }

  notify(): void {
    // no-op
  }

  isBusy(): boolean {
    return false;
  }

  async stop(): Promise<void> {
    // nothing in flight
  }

  async processOne(_mailId: string): Promise<void> {
    throw new Error('NOT_IMPLEMENTED: Pipeline.processOne (owner: BE-2)');
  }
}

export function createPipeline(
  _storage: StorageRepo,
  _provider: LlmProvider,
): Pipeline & PipelineRunner {
  return new StubPipeline();
}
