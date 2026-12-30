import { describe, expect, it } from 'vitest';
import {
  MAX_ATTACHMENT_CHARS_TO_MODEL, MAX_ATTACHMENTS_TO_MODEL, MAX_BODY_CHARS_TO_MODEL,
  MAX_PASTE_CHARS, MAX_UPLOAD_BYTES,
} from '@mri/contracts';
import { fromPastedText, fromSeed, fromUpload } from '../src/ingestion/index.js';

const upload = (filename: string, bytes: Buffer, mimeType = 'application/octet-stream') =>
  fromUpload({ filename, bytes, mimeType });

// A single page with a real cross-reference table. No fixture downloads or native tools.
function pdf(text: string): Buffer {
  const stream = 'BT /F1 12 Tf 20 100 Td (' + text + ') Tj ET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
  ];
  let data = '%PDF-1.4\n';
  let xref = 'xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((object, i) => {
    xref += String(data.length).padStart(10, '0') + ' 00000 n \n';
    data += (i + 1) + ' 0 obj\n' + object + '\nendobj\n';
  });
  return Buffer.from(data + xref + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + data.length + '\n%%EOF\n');
}

describe('ingestion', () => {
  it('preserves bare text exactly and flags model limits without inventing headers', () => {
    const body = ' '.repeat(2) + 'a'.repeat(MAX_BODY_CHARS_TO_MODEL) + '\r\n';
    expect(fromPastedText(body)).toMatchObject({
      source: 'paste', sender: null, recipients: [], subject: null, sentAt: null, body, truncated: true,
    });
    expect(fromPastedText('a'.repeat(MAX_BODY_CHARS_TO_MODEL)).truncated).toBe(false);
    expect(fromPastedText('Notes: Friday\n\nAgenda').body).toBe('Notes: Friday\n\nAgenda');
  });

  it('recognizes folded headers for both TXT and paste', async () => {
    const text = 'From: A <a@example.org>\r\nTo: b@example.org,\r\n c@example.org\r\nSubject: Report\r\n\r\n  Body\n';
    const expected = {
      sender: 'a@example.org', recipients: ['b@example.org', 'c@example.org'],
      sentAt: null, subject: 'Report', body: '  Body\n',
    };
    expect(fromPastedText(text)).toMatchObject(expected);
    expect(await upload('mail.TXT', Buffer.from(text), 'text/plain')).toMatchObject(expected);
  });

  it('decodes EML headers, body and a text attachment', async () => {
    const message = [
      'From: Ada <ada@example.org>', 'To: team@example.org', 'Cc: b@example.org',
      'Date: Thu, 04 Jun 2026 12:30:00 +0200', 'Subject: =?UTF-8?Q?June_update?=',
      'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=demo', '',
      '--demo', 'Content-Type: text/plain', '', 'See attachment.',
      '--demo', 'Content-Type: text/plain', 'Content-Disposition: attachment; filename=note.txt',
      'Content-Transfer-Encoding: base64', '', Buffer.from('Reference 0123\n').toString('base64'), '--demo--', '',
    ].join('\r\n');
    const mail = await upload('sample.eml', Buffer.from(message), 'message/rfc822');
    expect(mail).toMatchObject({
      source: 'upload', sender: 'ada@example.org', recipients: ['team@example.org', 'b@example.org'],
      sentAt: '2026-06-04T10:30:00.000Z', subject: 'June update',
      attachments: [{ filename: 'note.txt', text: 'Reference 0123\n', extractionNote: null }],
    });
    expect(mail.body.trim()).toBe('See attachment.');
  });

  it('does not replace an invalid EML date with the arrival time', async () => {
    const mail = await upload('bad-date.eml', Buffer.from('Date: invalid\r\n\r\nHello'));
    expect(mail).toMatchObject({ sentAt: null, sender: null, subject: null });
  });

  it('extracts a text PDF and records a note for a valid empty page', async () => {
    expect((await upload('a.pdf', pdf('Reference 123'), 'application/pdf')).body).toContain('Reference 123');
    expect(await upload('b.pdf', pdf(''))).toMatchObject({
      body: '', attachments: [{ filename: 'b.pdf', text: null, extractionNote: expect.stringContaining('OCR') }],
    });
  });

  it('retains long and excess attachments', () => {
    const seed = { id: 'x', from: '', to: [], subject: '', date: '', body: 'Hi' };
    const part = { filename: 'a.txt', extracted_text: 'a'.repeat(MAX_ATTACHMENT_CHARS_TO_MODEL + 1) };
    const mail = fromSeed({ ...seed, attachments: [part] });
    expect(mail.truncated).toBe(true);
    expect(mail.attachments[0].text).toBe(part.extracted_text);
    const attachments = Array(MAX_ATTACHMENTS_TO_MODEL + 1).fill({ ...part, extracted_text: 'x' });
    const many = fromSeed({ ...seed, attachments });
    expect(many.truncated).toBe(true);
    expect(many.attachments).toHaveLength(attachments.length);
  });

  it('rejects blank, oversized, mismatched, binary and unreadable inputs', async () => {
    expect(() => fromPastedText(' \n')).toThrow(expect.objectContaining({ code: 'empty_input' }));
    expect(() => fromPastedText('x'.repeat(MAX_PASTE_CHARS + 1))).toThrow(
      expect.objectContaining({ code: 'payload_too_large' }),
    );
    await expect(upload('a.txt', Buffer.alloc(MAX_UPLOAD_BYTES + 1))).rejects.toMatchObject({ code: 'payload_too_large' });
    await expect(upload('a.txt', pdf('x'), 'application/pdf')).rejects.toMatchObject({ code: 'unsupported_media_type' });
    await expect(upload('a.txt', Buffer.from([255]))).rejects.toMatchObject({ code: 'validation_error' });
    await expect(upload('a.pdf', Buffer.from('%PDF-broken'))).rejects.toMatchObject({ code: 'validation_error' });
    await expect(upload('a.eml', Buffer.from('unstructured'))).rejects.toMatchObject({ code: 'validation_error' });
  });
});
