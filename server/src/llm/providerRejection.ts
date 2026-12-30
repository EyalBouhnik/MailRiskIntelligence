import { LlmError } from '../ports/index.js';

// Only these constants and the HTTP status can cross the storage/API boundary.
// Provider messages, unknown codes and failed generations can contain mail or secrets.
const SAFE_REASONS = new Map([
  ['invalid_request_error', 'invalid request'],
  ['invalid_parameter', 'invalid parameter'],
  ['context_length_exceeded', 'model context limit exceeded'],
  ['request_too_large', 'request too large'],
  ['content_policy_violation', 'content policy violation'],
  ['json_validate_failed', 'JSON validation failed'],
]);

export class ProviderRejection extends LlmError {
  constructor(status: number, code: string | null) {
    const reason = SAFE_REASONS.get(code ?? '') ?? (status === 413 ? 'request too large' : null);
    super('invalid_request', `LLM provider rejected the request (HTTP ${status}${reason ? ', ' + reason : ''}).`);
  }
}
