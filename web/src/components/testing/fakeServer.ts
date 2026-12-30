/** TEST ONLY. Replaces fetch, so tests still go through the real API client. */
import {
  isTerminalStatus,
  type HealthResponse,
  type MailDetailResponse,
  type MailSummary,
} from '@mri/contracts';
import { vi } from 'vitest';
import { makeSummary } from './fixtures.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

export const apiError = (status: number, code: string, message: string): Response =>
  json(status, { error: { code, message, retryable: false } });

export class FakeServer {
  readonly details = new Map<string, MailDetailResponse>();
  readonly calls: { key: string; body: BodyInit | null | undefined }[] = [];
  /** Per "METHOD path" replacement response; throw to simulate a network failure. */
  readonly overrides = new Map<string, () => Response | Promise<Response>>();
  llmConfigured = true;

  constructor() {
    vi.stubGlobal('fetch', (path: string, init?: RequestInit) => this.handle(path, init));
  }

  put(...details: MailDetailResponse[]): void {
    for (const detail of details) this.details.set(detail.mail.id, detail);
  }

  count(key: string): number {
    return this.calls.filter((call) => call.key === key).length;
  }

  private async handle(path: string, init?: RequestInit): Promise<Response> {
    const key = `${init?.method ?? 'GET'} ${path}`;
    this.calls.push({ key, body: init?.body });
    const override = this.overrides.get(key);
    if (override) return override();

    if (key === 'GET /api/health') {
      const body: HealthResponse = {
        status: 'ok',
        contractVersion: '1.0.0',
        llm: { configured: this.llmConfigured, mode: 'llm', provider: null, model: null },
        storage: { mailCount: this.details.size, seeded: true },
      };
      return json(200, body);
    }
    if (key === 'GET /api/mails') {
      const mails = [...this.details.values()].map(toSummary);
      return json(200, { mails, processing: mails.some((m) => !isTerminalStatus(m.status)) });
    }
    const detail = this.details.get(path.split('/').at(-1) ?? '');
    return detail ? json(200, detail) : apiError(404, 'not_found', 'Email not found.');
  }
}

export const accepted = (id: string): Response => json(202, { id, status: 'queued' });

function toSummary({ mail, run }: MailDetailResponse): MailSummary {
  return makeSummary({
    id: mail.id,
    sender: mail.sender,
    subject: mail.subject,
    sentAt: mail.sentAt,
    receivedAt: mail.receivedAt,
    status: run.status,
    riskLevel: run.risk?.level ?? null,
    riskTags: run.risk?.tags ?? [],
    attachmentCount: mail.attachments.length,
    provenanceMode: run.provenance?.mode ?? null,
  });
}
