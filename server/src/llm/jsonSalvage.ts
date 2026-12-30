/**
 * OWNER: BE-2. Strict-first JSON parsing with one bounded recovery attempt.
 *
 * Order (candidate decision, docs/CONTRACT_FREEZE.md §6):
 *  1. JSON.parse(text) on the raw response. On success, return as-is (salvaged: false).
 *  2. Only on failure, attempt ONE bounded recovery: strip a ```json (or ```) fence
 *     if present, then scan for the first balanced top-level {...} and parse it.
 *  3. If recovery fails, throw InvalidModelJsonError. Never guess, repair fields,
 *     or return a partial object.
 */

export interface JsonParseResult {
  value: unknown;
  /** False when JSON.parse succeeded on the raw text. */
  salvaged: boolean;
}

export class InvalidModelJsonError extends Error {
  constructor(message = 'Model response was not valid JSON.') {
    super(message);
    this.name = 'InvalidModelJsonError';
  }
}

const FENCE_PATTERN = /```(?:json)?\s*([\s\S]*?)```/i;

/**
 * Finds the first balanced top-level `{...}` span, ignoring braces inside
 * double-quoted JSON strings and respecting backslash escapes.
 */
function extractFirstBalancedObject(input: string): string | null {
  const start = input.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < input.length; i += 1) {
    const ch = input[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return input.slice(start, i + 1);
      }
    }
  }

  return null;
}

export function parseModelJson(text: string): JsonParseResult {
  if (typeof text !== 'string' || text.length === 0) {
    throw new InvalidModelJsonError('Model response was empty.');
  }

  // Step 1: strict parse on unmodified input.
  try {
    return { value: JSON.parse(text), salvaged: false };
  } catch {
    // Fall through to one bounded recovery attempt.
  }

  // Step 2: strip a markdown code fence if present, then locate first balanced {...}.
  const fenceMatch = FENCE_PATTERN.exec(text);
  const candidateSource = fenceMatch ? fenceMatch[1] : text;
  const balanced = extractFirstBalancedObject(candidateSource);
  if (balanced === null) {
    throw new InvalidModelJsonError('Model response did not contain a valid JSON object.');
  }

  try {
    return { value: JSON.parse(balanced), salvaged: true };
  } catch {
    throw new InvalidModelJsonError('Model response contained malformed JSON.');
  }
}
