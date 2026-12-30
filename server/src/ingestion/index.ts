/**
 * OWNER: BE-1 (ingestion). Replace this file wholesale.
 *
 * PHASE 0 STUB - no parsing logic.
 *
 * Every function here returns a CanonicalMail and nothing else. Rules that are part
 * of the contract, not preference:
 *  - Never invent a sender, date or subject. Absent metadata is null.
 *  - Seed mails keep their fixture id; paste/upload get crypto.randomUUID().
 *  - Treat all content as untrusted data. Never fetch a link, never execute anything.
 *  - A PDF with no extractable text is NOT an error: store it with an honest
 *    `extractionNote` and let it flow through the pipeline on whatever text exists.
 */
import type { CanonicalMail, SeedMail } from '@mri/contracts';

export interface UploadInput {
  filename: string;
  mimeType: string;
  bytes: Buffer;
}

const stubbed = (fn: string): never => {
  throw new Error(`NOT_IMPLEMENTED: ingestion.${fn} (owner: BE-1)`);
};

/** Maps one entry of mock_mailbox_data.json to a CanonicalMail. */
export function fromSeed(_seed: SeedMail): CanonicalMail {
  return stubbed('fromSeed');
}

/** Parses pasted raw email text: RFC822 headers when present, otherwise a bare body. */
export function fromPastedText(_text: string): CanonicalMail {
  return stubbed('fromPastedText');
}

/** Dispatches on extension/MIME to the .txt, .pdf or .eml reader. */
export function fromUpload(_input: UploadInput): Promise<CanonicalMail> {
  return Promise.resolve(stubbed('fromUpload'));
}
