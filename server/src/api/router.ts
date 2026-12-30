/**
 * OWNER: BE-1 (API). Replace the stubbed handlers; keep the route table and the
 * error envelope exactly as frozen in @mri/contracts.
 *
 * PHASE 0 STUB - only GET /api/health is wired, so the scaffold can be verified to
 * run. Every other route returns the frozen error envelope with an explicit
 * not-implemented message rather than inventing a response shape.
 *
 * Contract reminders:
 *  - POST /api/mails accepts EITHER application/json {source:'paste',text} OR
 *    multipart/form-data with field `file`. Anything else -> 415.
 *  - POST returns 202 {id,status}; the request never waits for processing.
 *  - GET /api/mails returns {mails, processing}; the client polls only while
 *    `processing` is true.
 */
import { Router } from 'express';
import {
  API_ROUTES,
  CONTRACT_VERSION,
  type HealthResponse,
} from '@mri/contracts';
import type { LlmProvider, Pipeline, StorageRepo } from '../ports/index.js';
import { AppError, sendError } from '../errors.js';
import { config } from '../config.js';

export interface ApiDeps {
  storage: StorageRepo;
  pipeline: Pipeline;
  provider: LlmProvider;
}

export function createApiRouter(deps: ApiDeps): Router {
  const router = Router();

  router.get(API_ROUTES.health, (_req, res) => {
    const body: HealthResponse = {
      status: 'ok',
      contractVersion: CONTRACT_VERSION,
      llm: {
        configured: deps.provider.configured,
        mode: deps.provider.mode,
        provider: config.llm.provider === 'off' ? null : config.llm.provider,
        model: deps.provider.model,
      },
      storage: {
        mailCount: deps.storage.countMails(),
        seeded: deps.storage.countMails() > 0,
      },
    };
    res.json(body);
  });

  const todo = (what: string) => (_req: unknown, res: Parameters<typeof sendError>[0]) =>
    sendError(
      res,
      new AppError('internal_error', `Not implemented yet: ${what} (owner: BE-1).`, false),
    );

  router.get(API_ROUTES.mails, todo('GET /api/mails'));
  router.post(API_ROUTES.mails, todo('POST /api/mails'));
  router.get('/api/mails/:id', todo('GET /api/mails/:id'));
  router.post('/api/mails/:id/retry', todo('POST /api/mails/:id/retry'));
  router.get(API_ROUTES.graph, todo('GET /api/graph'));

  return router;
}
