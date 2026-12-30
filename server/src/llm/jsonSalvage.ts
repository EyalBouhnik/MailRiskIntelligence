/**
 * OWNER: BE-2. PHASE 0 STUB - signature frozen, body not implemented.
 *
 * Required order (candidate decision): STRICT FIRST, then controlled recovery.
 *  1. JSON.parse(text) on the raw response. If it succeeds, use it - no rewriting.
 *  2. Only on failure, attempt ONE bounded recovery: strip a ```json fence, then scan
 *     for the first balanced top-level {...} and parse that.
 *  3. If recovery fails, this is an invalid response. Do not guess, do not repair
 *     fields, do not hand a partial object to validation.
 *
 * Recovery must report whether it was used, so provenance and tests can tell a clean
 * response apart from a salvaged one.
 */

export interface JsonParseResult {
  value: unknown;
  /** False when JSON.parse succeeded on the raw text. */
  salvaged: boolean;
}

export function parseModelJson(_text: string): JsonParseResult {
  throw new Error('NOT_IMPLEMENTED: parseModelJson (owner: BE-2)');
}
