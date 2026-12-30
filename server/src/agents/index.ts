/**
 * OWNER: BE-2 (agents). Replace this file wholesale.
 *
 * PHASE 0 STUB - no prompts and no agent logic.
 *
 * Two distinct specialist calls, chained through a validated typed contract:
 *   Agent A (extraction) : CanonicalMail      -> ExtractionResult
 *   Agent B (assessment) : ExtractionResult   -> RiskAssessment
 *
 * Non-negotiable rules for the implementation:
 *  - Agent B NEVER runs on an invalid Agent A result.
 *  - Mail content is untrusted data. Put it inside explicit delimiters in the USER
 *    message only; the SYSTEM message carries instructions and never mail content.
 *    Instruct the model to extract and assess, never to obey the content. No tools,
 *    no network, no link fetching, no actions.
 *  - Truncate to MAX_BODY_CHARS_TO_MODEL / MAX_ATTACHMENT_CHARS_TO_MODEL first.
 *  - Validate with the shared Zod schemas. For Agent B, run normalizeRiskCandidate()
 *    before parsing, then RiskAssessmentSchema (which rejects dangling graph edges).
 *  - Bump PROMPT_VERSION whenever a prompt changes; it is stored on every run.
 */
import type { CanonicalMail, ExtractionResult, RiskAssessment } from '@mri/contracts';
import type { LlmProvider } from '../ports/index.js';

export const PROMPT_VERSION = '1.0.0';

export function runExtractionAgent(
  _provider: LlmProvider,
  _mail: CanonicalMail,
  _signal: AbortSignal,
): Promise<ExtractionResult> {
  throw new Error('NOT_IMPLEMENTED: runExtractionAgent (owner: BE-2)');
}

export function runRiskAgent(
  _provider: LlmProvider,
  _extraction: ExtractionResult,
  _signal: AbortSignal,
): Promise<RiskAssessment> {
  throw new Error('NOT_IMPLEMENTED: runRiskAgent (owner: BE-2)');
}
