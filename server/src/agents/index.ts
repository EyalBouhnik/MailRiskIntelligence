/**
 * OWNER: BE-2 (agents).
 *
 * Two distinct specialist LLM calls chained through frozen Zod contracts:
 *   Agent A (extraction): CanonicalMail    -> ExtractionResult
 *   Agent B (assessment): ExtractionResult -> RiskAssessment
 */
import {
  ExtractionResultSchema,
  RiskAssessmentSchema,
  normalizeRiskCandidate,
  type CanonicalMail,
  type ExtractionResult,
  type LlmMode,
  type RiskAssessment,
} from '@mri/contracts';
import type { LlmProvider } from '../ports/index.js';
import { parseModelJson } from '../llm/jsonSalvage.js';
import {
  EXTRACTION_SYSTEM_PROMPT,
  PROMPT_VERSION,
  RISK_SYSTEM_PROMPT,
  buildExtractionUserMessage,
  buildRiskUserMessage,
  computeFixtureKey,
} from './prompts.js';

export {
  PROMPT_VERSION,
  EXTRACTION_SYSTEM_PROMPT,
  RISK_SYSTEM_PROMPT,
  buildExtractionUserMessage,
  buildRiskUserMessage,
  computeFixtureKey,
} from './prompts.js';

export type InvalidOutputReason = 'invalid_json' | 'schema_validation';

/**
 * Raised when a provider returned text that could not be parsed or failed Zod
 * schema validation. Eligible for a single pipeline retry. Never contains raw
 * mail content, model payloads, or secrets.
 */
export class InvalidModelOutputError extends Error {
  constructor(
    readonly stage: 'extraction' | 'assessment',
    readonly reason: InvalidOutputReason,
    message: string,
    readonly salvaged = false,
    readonly issues: readonly string[] = [],
  ) {
    super(message);
    this.name = 'InvalidModelOutputError';
  }
}

export interface AgentExecutionResult<T> {
  result: T;
  mode: LlmMode;
  provider: string | null;
  model: string | null;
  salvaged: boolean;
}

function formatZodIssues(
  issues: ReadonlyArray<{ path: Array<string | number>; code: string }>,
): string[] {
  return issues.slice(0, 10).map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join('.') : '<root>';
    return `${path}: ${issue.code}`;
  });
}

export async function executeExtractionAgent(
  provider: LlmProvider,
  mail: CanonicalMail,
  signal: AbortSignal,
): Promise<AgentExecutionResult<ExtractionResult>> {
  const user = buildExtractionUserMessage(mail);
  const fixtureKey = computeFixtureKey('extraction', EXTRACTION_SYSTEM_PROMPT, user);

  const response = await provider.complete(
    {
      system: EXTRACTION_SYSTEM_PROMPT,
      user,
      operation: 'extraction',
      fixtureKey,
    },
    signal,
  );

  let parsedValue: unknown;
  let salvaged: boolean;
  try {
    const parsed = parseModelJson(response.text);
    parsedValue = parsed.value;
    salvaged = parsed.salvaged;
  } catch {
    throw new InvalidModelOutputError(
      'extraction',
      'invalid_json',
      'Extraction model response was not valid JSON.',
    );
  }

  const validated = ExtractionResultSchema.safeParse(parsedValue);
  if (!validated.success) {
    throw new InvalidModelOutputError(
      'extraction',
      'schema_validation',
      'Extraction model response did not match the required schema.',
      salvaged,
      formatZodIssues(validated.error.issues),
    );
  }

  return {
    result: validated.data,
    mode: response.mode,
    provider: response.provider,
    model: response.model,
    salvaged,
  };
}

export async function executeRiskAgent(
  provider: LlmProvider,
  extraction: ExtractionResult,
  signal: AbortSignal,
): Promise<AgentExecutionResult<RiskAssessment>> {
  const user = buildRiskUserMessage(extraction);
  const fixtureKey = computeFixtureKey('assessment', RISK_SYSTEM_PROMPT, user);

  const response = await provider.complete(
    {
      system: RISK_SYSTEM_PROMPT,
      user,
      operation: 'assessment',
      fixtureKey,
    },
    signal,
  );

  let parsedValue: unknown;
  let salvaged: boolean;
  try {
    const parsed = parseModelJson(response.text);
    parsedValue = parsed.value;
    salvaged = parsed.salvaged;
  } catch {
    throw new InvalidModelOutputError(
      'assessment',
      'invalid_json',
      'Risk assessment model response was not valid JSON.',
    );
  }

  const normalized = normalizeRiskCandidate(parsedValue);
  const validated = RiskAssessmentSchema.safeParse(normalized);
  if (!validated.success) {
    throw new InvalidModelOutputError(
      'assessment',
      'schema_validation',
      'Risk assessment model response did not match the required schema.',
      salvaged,
      formatZodIssues(validated.error.issues),
    );
  }

  return {
    result: validated.data,
    mode: response.mode,
    provider: response.provider,
    model: response.model,
    salvaged,
  };
}

export async function runExtractionAgent(
  provider: LlmProvider,
  mail: CanonicalMail,
  signal: AbortSignal,
): Promise<ExtractionResult> {
  const execution = await executeExtractionAgent(provider, mail, signal);
  return execution.result;
}

export async function runRiskAgent(
  provider: LlmProvider,
  extraction: ExtractionResult,
  signal: AbortSignal,
): Promise<RiskAssessment> {
  const execution = await executeRiskAgent(provider, extraction, signal);
  return execution.result;
}
