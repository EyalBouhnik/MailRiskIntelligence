/**
 * ARCHITECT-OWNED. The single way the API reports failure.
 *
 * Every non-2xx body is `{ error: { code, message, retryable, details? } }`.
 * `message` is written for a user: no stack traces, no provider payloads, no keys,
 * no raw mail content.
 */
import type { Response } from 'express';
import { ERROR_CODE_STATUS, type ApiError, type ErrorCode } from '@mri/contracts';

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly retryable = false,
    readonly details?: string[],
  ) {
    super(message);
    this.name = 'AppError';
  }

  get status(): number {
    return ERROR_CODE_STATUS[this.code];
  }

  toBody(): ApiError {
    return {
      error: {
        code: this.code,
        message: this.message,
        retryable: this.retryable,
        ...(this.details && this.details.length > 0 ? { details: this.details } : {}),
      },
    };
  }
}

export function sendError(res: Response, error: AppError): void {
  res.status(error.status).json(error.toBody());
}

export const notImplemented = (owner: string, what: string): AppError =>
  new AppError('internal_error', `Not implemented yet (${what}, owner: ${owner}).`, false);
