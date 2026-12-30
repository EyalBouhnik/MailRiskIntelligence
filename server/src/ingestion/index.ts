import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { parseAddressHeader, simpleParser, type Attachment as MimePart } from 'mailparser';
import {
  ALLOWED_UPLOAD_EXTENSIONS, ALLOWED_UPLOAD_MIME_TYPES, CanonicalMailSchema,
  MAX_ATTACHMENT_CHARS_TO_MODEL, MAX_ATTACHMENTS_TO_MODEL, MAX_BODY_CHARS_TO_MODEL,
  MAX_PASTE_CHARS, MAX_UPLOAD_BYTES, SeedFileSchema,
  type Attachment, type CanonicalMail, type SeedMail,
} from '@mri/contracts';
import { AppError } from '../errors.js';
import type { StorageRepo } from '../ports/index.js';
import { pdfText } from './pdf.js';

export interface UploadInput {
  filename: string;
  mimeType: string;
  bytes: Buffer;
}

type Content = Pick<CanonicalMail, 'body'> &
  Partial<Pick<CanonicalMail, 'sender' | 'recipients' | 'sentAt' | 'subject' | 'attachments'>>;

function normalize(source: CanonicalMail['source'], content: Content, id?: string): CanonicalMail {
  const { body, attachments = [] } = content;
  if (!body.trim() && !attachments.length) {
    throw new AppError('empty_input', 'Provide a message body or attachment.');
  }
  const result = CanonicalMailSchema.safeParse({
    id: id ?? randomUUID(), source,
    sender: content.sender || null, recipients: content.recipients ?? [],
    sentAt: content.sentAt ?? null, subject: content.subject || null,
    body, attachments, receivedAt: new Date().toISOString(),
    truncated: body.length > MAX_BODY_CHARS_TO_MODEL ||
      attachments.length > MAX_ATTACHMENTS_TO_MODEL ||
      attachments.some(a => (a.text?.length ?? 0) > MAX_ATTACHMENT_CHARS_TO_MODEL),
  });
  if (!result.success || body.includes('\0')) {
    throw new AppError('validation_error', 'Invalid message text, headers or attachment metadata.');
  }
  return result.data;
}

export function fromSeed(seed: SeedMail): CanonicalMail {
  return normalize('seed', {
    sender: seed.from, recipients: seed.to, subject: seed.subject, sentAt: seed.date || null,
    body: seed.body,
    attachments: seed.attachments.map(a => ({
      filename: a.filename, contentType: null, text: a.extracted_text, extractionNote: null,
    })),
  }, seed.id);
}

export function seedMailbox(storage: StorageRepo, seedFile: string): void {
  let mails: CanonicalMail[];
  try {
    const file = SeedFileSchema.parse(JSON.parse(readFileSync(seedFile, 'utf8')));
    mails = file.emails.map(fromSeed);
  } catch {
    throw new AppError('validation_error', 'Cannot read the seed mailbox. Check its path and format.');
  }
  for (const mail of mails) storage.insertMail(mail);
}

// mailparser substitutes "now" for an invalid Date. Only use the source header.
function sentAt(header?: string): string | null {
  // Date.parse accepts fragments such as a year alone and fills missing fields.
  if (!header || !/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\s+[a-z]{3}\s+\d{4})(?:T|\s+)\d{1,2}:\d{2}/i.test(header)) {
    return null;
  }
  const time = Date.parse(header);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function addresses(values: string[]): string[] {
  return parseAddressHeader(values, { flatten: true }).value
    .map(entry => entry.address || entry.name).filter(Boolean);
}

function plainText(text: string): Content {
  const separator = /\r?\n\r?\n/.exec(text);
  if (!separator) return { body: text };
  const lines = text.slice(0, separator.index).replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/);
  const headers = new Map<string, string[]>();
  for (const line of lines) {
    const match = /^([a-z0-9-]+):(.*)$/i.exec(line);
    if (!match) return { body: text };
    const key = match[1].toLowerCase();
    const values = headers.get(key) ?? [];
    values.push(match[2].trim());
    headers.set(key, values);
  }
  if (!['from', 'to', 'cc', 'bcc', 'date', 'subject'].some(key => headers.has(key))) {
    return { body: text };
  }
  return {
    sender: addresses(headers.get('from') ?? [])[0] ?? null,
    recipients: addresses(['to', 'cc', 'bcc'].flatMap(key => headers.get(key) ?? [])),
    subject: headers.get('subject')?.[0], sentAt: sentAt(headers.get('date')?.[0]),
    body: text.slice(separator.index + separator[0].length),
  };
}

export function fromPastedText(text: string): CanonicalMail {
  if (text.length > MAX_PASTE_CHARS) {
    throw new AppError('payload_too_large', 'Shorten the pasted message or upload a file.');
  }
  return normalize('paste', plainText(text));
}

function decodeText(bytes: Buffer): string {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!text.includes('\0')) return text;
  } catch {
    // Decoder messages must not escape into the API.
  }
  throw new AppError('validation_error', 'Upload a readable UTF-8 text file.');
}

const noPdfText = 'No extractable text. This may be a scanned PDF. OCR is not supported.';

async function attachment(part: MimePart, index: number): Promise<Attachment> {
  const filename = part.filename || 'attachment-' + (index + 1);
  const contentType = part.contentType;
  let text: string | null = null;
  let extractionNote: string | null = null;
  try {
    if (contentType === 'application/pdf' || /\.pdf$/i.test(filename)) {
      text = await pdfText(part.content);
      if (!text) extractionNote = noPdfText;
    } else if (contentType.startsWith('text/') || /\.txt$/i.test(filename)) {
      text = decodeText(part.content);
    } else {
      extractionNote = 'Text extraction is unavailable for this attachment type.';
    }
  } catch {
    extractionNote = 'The attachment could not be read.';
  }
  return { filename, contentType, text, extractionNote };
}

async function eml(bytes: Buffer): Promise<Content> {
  if (!bytes.toString('latin1').trim()) throw new AppError('empty_input', 'Choose a non-empty EML file.');
  try {
    const parsed = await simpleParser(bytes, {
      skipImageLinks: true, skipTextLinks: true, skipTextToHtml: true, checksumAlgo: false,
    });
    const headers = parsed.headerLines;
    if (!headers.some(h => /^(from|to|cc|bcc|date|subject|message-id|mime-version|content-type)$/.test(h.key))) {
      throw new AppError('validation_error', 'Expected an EML file with email headers.');
    }
    const raw = (key: string) => headers.filter(h => h.key === key)
      .map(h => h.line.slice(h.line.indexOf(':') + 1).replace(/\r?\n[ \t]+/g, ' ').trim());
    const attachments: Attachment[] = [];
    for (const part of parsed.attachments) {
      attachments.push(await attachment(part, attachments.length));
    }
    return {
      sender: addresses(raw('from'))[0] ?? null,
      recipients: addresses([...raw('to'), ...raw('cc'), ...raw('bcc')]),
      sentAt: sentAt(raw('date')[0]), subject: parsed.subject,
      body: parsed.text ?? '', attachments,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('validation_error', 'Could not read the EML file.');
  }
}

export async function fromUpload({ filename, mimeType, bytes }: UploadInput): Promise<CanonicalMail> {
  if (bytes.length > MAX_UPLOAD_BYTES) {
    throw new AppError('payload_too_large', 'Upload a file of 2 MiB or less.');
  }
  if (!bytes.length) throw new AppError('empty_input', 'Choose a non-empty file.');
  const ext = extname(filename).toLowerCase();
  const mime = mimeType.split(';')[0].trim().toLowerCase();
  const types: Record<string, string> = {
    '.txt': 'text/plain', '.pdf': 'application/pdf', '.eml': 'message/rfc822',
  };
  if (!ALLOWED_UPLOAD_EXTENSIONS.some(value => value === ext) ||
      !ALLOWED_UPLOAD_MIME_TYPES.some(value => value === mime) ||
      (mime !== 'application/octet-stream' && mime !== types[ext])) {
    throw new AppError('unsupported_media_type', 'Choose a TXT, PDF or EML file with a matching type.');
  }
  if (ext === '.eml') return normalize('upload', await eml(bytes));
  if (ext === '.txt') return normalize('upload', plainText(decodeText(bytes)));

  const text = await pdfText(bytes);
  return normalize('upload', text ? { body: text } : {
    body: '', attachments: [{ filename, contentType: types[ext], text: null, extractionNote: noPdfText }],
  });
}
