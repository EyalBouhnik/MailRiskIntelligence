import { existsSync } from 'node:fs';
import { config } from './config.js';
import { createStorage } from './storage/index.js';

if (!existsSync(config.databasePath)) throw new Error('Start the application once before recovery.');
if (config.llm.provider !== 'groq' || !config.llm.configured) {
  throw new Error('Configure Groq before retrying the sample mailbox.');
}

const storage = createStorage(config.databasePath);
try {
  for (const item of storage.listMailSummaries()) {
    const record = storage.getMail(item.id);
    if (record?.mail.source !== 'seed') continue;
    console.log(item.id, item.status, record.run.error?.stage ?? '-', record.run.error?.code ?? '-');
  }
  console.log('Requeued rate-limited seed messages:', storage.requeueRateLimitedSeeds());
} finally {
  storage.close();
}
