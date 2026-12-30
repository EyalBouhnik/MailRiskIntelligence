import { Worker } from 'node:worker_threads';
import { AppError } from '../errors.js';

// Keep the legacy parser's CPU work and diagnostics off the API thread. It
// receives only the document bytes and returns plain text. No rendering or OCR.
export async function pdfText(bytes: Buffer): Promise<string | null> {
  const invalid = new AppError('validation_error', 'Choose a readable, unencrypted PDF file.');
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw invalid;

  const worker = new Worker(new URL('./pdf-worker.mjs', import.meta.url), {
    workerData: new Uint8Array(bytes), env: {}, execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 128 },
    stdout: true, stderr: true,
  });
  worker.stdout.resume();
  worker.stderr.resume();
  const timeout = setTimeout(() => void worker.terminate(), 5000);
  try {
    return await new Promise<string | null>((resolve, reject) => {
      worker.once('message', resolve);
      worker.once('error', () => reject(invalid));
      worker.once('exit', () => reject(invalid));
    });
  } finally {
    clearTimeout(timeout);
    await worker.terminate();
  }
}
