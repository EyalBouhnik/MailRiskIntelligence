/**
 * OWNER: BE-2. Null provider used when LLM is disabled or credentials are missing.
 */
import type { LlmProvider, LlmRequest, LlmResponse } from '../ports/index.js';
import { LlmError } from '../ports/index.js';

export class NullProvider implements LlmProvider {
  readonly mode = 'unavailable' as const;
  readonly configured = false;

  constructor(
    readonly name: string,
    readonly model: string | null = null,
    private readonly reason = 'No LLM provider is configured.',
  ) {}

  async complete(_request: LlmRequest, _signal: AbortSignal): Promise<LlmResponse> {
    throw new LlmError('not_configured', this.reason);
  }
}
