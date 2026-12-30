import { createRequire } from 'node:module';
import { parentPort, workerData } from 'node:worker_threads';

// The pinned pdf-parse wrapper silently replaces page errors with blank text.
// Use its bundled text engine directly so unreadable files and scans stay distinct.
const require = createRequire(import.meta.url);
const { PDFJS } = require('pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js');
PDFJS.isEvalSupported = false;
PDFJS.verbosity = 0;

const task = PDFJS.getDocument({ data: workerData, stopAtErrors: true });
const doc = await task.promise;
const pages = [];
for (let page = 1; page <= doc.numPages; page++) {
  const { items } = await (await doc.getPage(page)).getTextContent();
  pages.push(items.map(({ str, transform }, i) =>
    i && items[i - 1].transform[5] !== transform[5] ? '\n' + str : str,
  ).join(''));
}
const text = pages.join('\n\n');
parentPort.postMessage(text.trim() ? text : null);
