/**
 * ARCHITECT-OWNED (integration point). Changes here need coordination.
 *
 * Composition root: build the three adapters, wire them, boot. Nothing in this file
 * knows how any of them work.
 */
import express from 'express';
import { config, describeLlmConfig } from './config.js';
import { createStorage } from './storage/index.js';
import { createLlmProvider } from './llm/index.js';
import { createPipeline } from './pipeline/index.js';
import { createApiRouter } from './api/router.js';
import { AppError, sendError } from './errors.js';

function main(): void {
  const storage = createStorage(config.databasePath);
  storage.migrate();

  // Crash recovery: anything left mid-flight goes back on the queue.
  const requeued = storage.requeueInterruptedRuns();
  if (requeued > 0) {
    console.log(`[boot] requeued ${requeued} interrupted run(s)`);
  }

  // TODO(BE-1): seed from config.seedFile here, idempotently, before pipeline.start().

  const provider = createLlmProvider();
  const pipeline = createPipeline(storage, provider);

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(createApiRouter({ storage, pipeline, provider }));

  app.use((_req, res) => {
    sendError(res, new AppError('not_found', 'Unknown endpoint.'));
  });

  // Express 5 forwards rejected async handlers here.
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof AppError) {
      sendError(res, error);
      return;
    }
    console.error('[api] unhandled error:', error);
    sendError(res, new AppError('internal_error', 'Something went wrong.'));
  });

  pipeline.start();

  const server = app.listen(config.port, () => {
    console.log(`[boot] API listening on http://localhost:${config.port}`);
    console.log(`[boot] LLM: ${describeLlmConfig()}`);
    console.log(`[boot] database: ${config.databasePath}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[boot] ${signal} received, shutting down`);
    server.close(() => {
      void pipeline.stop().then(() => {
        storage.close();
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
