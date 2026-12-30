/**
 * FROZEN INTERFACE - architect-owned. Implemented by BE-2, consumed by the API.
 *
 * The API never awaits processing: POST returns 202 immediately and the worker
 * drains the queue in the background at PIPELINE_CONCURRENCY.
 */
export interface Pipeline {
  /** Begins draining queued mails. Safe to call once at boot. */
  start(): void;

  /** Nudges the worker after a new mail is enqueued. Must be non-blocking. */
  notify(): void;

  /** True while a mail is actively being processed. */
  isBusy(): boolean;

  /** Stops accepting new work and waits for the in-flight mail, for clean shutdown and tests. */
  stop(): Promise<void>;
}

/**
 * Also implemented by BE-2: used by tests and by POST /api/mails/:id/retry to run
 * one mail to a terminal state deterministically.
 */
export interface PipelineRunner {
  processOne(mailId: string): Promise<void>;
}
