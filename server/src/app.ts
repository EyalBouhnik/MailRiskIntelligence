import express, { type ErrorRequestHandler } from 'express';
import { createApiRouter, type ApiDeps } from './api/router.js';
import { AppError, sendError } from './errors.js';

// Body parser errors can include the original mail. Never log or echo the raw error.
const handleRequestError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof AppError) return sendError(res, error);
  const status = error && typeof error === 'object' && 'status' in error ? error.status : null;
  if (status === 413) return sendError(res, new AppError('payload_too_large', 'Request body is too large.'));
  if (status === 415) return sendError(res, new AppError('unsupported_media_type', 'Unsupported request encoding.'));
  if (status === 400) return sendError(res, new AppError('validation_error', 'Invalid request body.'));
  sendError(res, new AppError('internal_error', 'Something went wrong.'));
};

export function createApp(deps: ApiDeps) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(createApiRouter(deps));
  app.use((_req, res) => sendError(res, new AppError('not_found', 'Unknown endpoint.')));
  app.use(handleRequestError);
  return app;
}
