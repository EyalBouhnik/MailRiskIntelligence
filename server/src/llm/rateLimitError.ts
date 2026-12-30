import { LlmError } from '../ports/index.js';

// Keep the full provider deadline separate from the bounded per-attempt retry delay.
export class RateLimitError extends LlmError {
  constructor(readonly resumeAt: number, retryAfterMs: number | null) {
    super('transient', 'LLM rate limit reached.', retryAfterMs);
  }
}
