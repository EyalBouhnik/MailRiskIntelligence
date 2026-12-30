/**
 * TEST DATA ONLY. Imported by *.test files, never by the application. Assessments
 * here are hand-written to exercise the UI; they are not model output.
 */
import type {
  MailDetailResponse,
  MailSummary,
  ProcessingRunView,
} from '@mri/contracts';

export function makeSummary(overrides: Partial<MailSummary> = {}): MailSummary {
  return {
    id: 'T001',
    sender: 'sender@example.com',
    subject: 'Test subject',
    sentAt: '2026-06-02T08:14:00Z',
    receivedAt: '2026-06-10T00:00:00Z',
    status: 'completed',
    riskLevel: 'high',
    riskTags: ['payment-detail-change'],
    attachmentCount: 0,
    provenanceMode: 'llm',
    ...overrides,
  };
}

const EMPTY_RUN: ProcessingRunView = {
  status: 'queued',
  extraction: null,
  risk: null,
  entities: [],
  relationships: [],
  error: null,
  provenance: null,
  startedAt: null,
  finishedAt: null,
  attempts: 0,
};

const EXTRACTION: ProcessingRunView['extraction'] = {
  sender: 'sender@example.com',
  recipients: ['ap@example.com'],
  sentAt: null,
  subject: 'Test subject',
  summary: 'The sender asks for payment to a new account.',
  facts: [{ kind: 'amount', value: '$47,300', evidence: 'invoice for $47,300' }],
  attachmentFacts: [
    {
      filename: 'invoice.pdf',
      summary: null,
      facts: [{ kind: 'account', value: 'ending 9902', evidence: null }],
    },
  ],
};

export const RUNS = {
  queued: EMPTY_RUN,
  assessing: { ...EMPTY_RUN, status: 'assessing', extraction: EXTRACTION, attempts: 1 },
  unassessed: { ...EMPTY_RUN, status: 'unassessed' },
  failedAfterExtraction: {
    ...EMPTY_RUN,
    status: 'failed',
    extraction: EXTRACTION,
    attempts: 1,
    error: {
      stage: 'assessment',
      code: 'llm_timeout',
      message: 'The AI provider did not answer in time.',
      retryable: true,
    },
  },
  completed: {
    ...EMPTY_RUN,
    status: 'completed',
    extraction: EXTRACTION,
    attempts: 1,
    risk: {
      level: 'high',
      rationale: 'Payment details changed without independent confirmation.',
      tags: ['payment-detail-change'],
      entities: [],
      relationships: [],
    },
    entities: [
      {
        id: 'ent-1',
        mailId: 'T001',
        localId: 'e1',
        type: 'organization',
        label: 'Example Supplies',
        normalizedValue: null,
        canonicalKey: null,
        evidence: null,
      },
      {
        id: 'ent-2',
        mailId: 'T001',
        localId: 'e2',
        type: 'account',
        label: 'Account ending 9902',
        normalizedValue: null,
        canonicalKey: null,
        evidence: null,
      },
    ],
    relationships: [
      {
        id: 'rel-1',
        mailId: 'T001',
        sourceEntityId: 'ent-1',
        targetEntityId: 'ent-2',
        type: 'references_account',
        evidence: 'use the new account',
      },
    ],
    provenance: {
      mode: 'llm',
      provider: 'test-provider',
      model: 'test-model',
      promptVersion: 'test',
      contractVersion: '1.0.0',
    },
    finishedAt: '2026-06-10T00:01:00Z',
  },
} satisfies Record<string, ProcessingRunView>;

export function makeDetail(
  run: ProcessingRunView,
  mail: Partial<MailDetailResponse['mail']> = {},
): MailDetailResponse {
  return {
    mail: {
      id: 'T001',
      source: 'seed',
      sender: 'sender@example.com',
      recipients: ['ap@example.com'],
      sentAt: '2026-06-02T08:14:00Z',
      subject: 'Test subject',
      body: 'Please use the new account.',
      attachments: [],
      receivedAt: '2026-06-10T00:00:00Z',
      truncated: false,
      ...mail,
    },
    run,
  };
}
