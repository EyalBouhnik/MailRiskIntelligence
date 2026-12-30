/**
 * ARCHITECT-OWNED (integration point). Changes here need coordination.
 *
 * Composition root: build the three adapters, wire them, boot. Nothing in this file
 * knows how any of them work.
 */
import { createApp } from './app.js';
import { config, describeLlmConfig } from './config.js';
import { createStorage } from './storage/index.js';
import { createLlmProvider } from './llm/index.js';
import { createPipeline } from './pipeline/index.js';
import { seedMailbox } from './ingestion/index.js';

function main(): void {
  const storage = createStorage(config.databasePath);
  storage.migrate();

  // Crash recovery: anything left mid-flight goes back on the queue.
  const requeued = storage.requeueInterruptedRuns();
  if (requeued > 0) {
    console.log(`[boot] requeued ${requeued} interrupted run(s)`);
  }

  seedMailbox(storage, config.seedFile);

  const provider = createLlmProvider();
  const pipeline = createPipeline(storage, provider, { minIntervalMs: config.llm.minIntervalMs });

  const app = createApp({ storage, pipeline, provider });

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
