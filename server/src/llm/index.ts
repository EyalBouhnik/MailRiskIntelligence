/**
 * OWNER: BE-2 (LLM transport). Replace this file wholesale.
 *
 * PHASE 0 STUB - no provider logic.
 *
 * Planned implementation:
 *  - `OpenAICompatProvider`: one fetch-based client. Groq and Ollama are both
 *    OpenAI-compatible, so base URL + model + optional key covers both.
 *  - `FixtureProvider`: replays data/llm_fixtures.json keyed by LlmRequest.fixtureKey.
 *    A MISS MUST throw LlmError('fixture_miss') - it must never synthesise an answer
 *    for a mail it has no recording for. New emails in fixture mode become
 *    `unassessed`, with an honest message.
 *  - `NullProvider`: configured = false; every call throws LlmError('not_configured').
 *
 * JSON handling lives in jsonSalvage.ts, not here: a provider returns raw text.
 */
import type { LlmProvider, LlmRequest, LlmResponse } from '../ports/index.js';
import { LlmError } from '../ports/index.js';
import { config } from '../config.js';

class NullProvider implements LlmProvider {
  readonly name = config.llm.provider;
  readonly model = config.llm.model;
  readonly mode = 'unavailable' as const;
  readonly configured = false;

  async complete(_request: LlmRequest, _signal: AbortSignal): Promise<LlmResponse> {
    throw new LlmError('not_configured', 'No LLM provider is configured.');
  }
}

/** Phase 0: always returns the null provider. BE-2 implements real selection. */
export function createLlmProvider(): LlmProvider {
  return new NullProvider();
}
