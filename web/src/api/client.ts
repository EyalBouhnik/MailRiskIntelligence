/**
 * ARCHITECT-OWNED (transport only). FE-1 builds UI on top of this; changes to the
 * request/response shapes need coordination because the server validates against
 * the same contracts.
 *
 * Every response is parsed with the shared Zod schema, so a server contract break
 * surfaces here as a clear error instead of an undefined field deep in a component.
 */
import {
  API_ROUTES,
  ApiErrorSchema,
  CreateMailResponseSchema,
  GraphResponseSchema,
  HealthResponseSchema,
  MailDetailResponseSchema,
  MailListResponseSchema,
  type ApiErrorBody,
  type CreateMailResponse,
  type GraphResponse,
  type HealthResponse,
  type MailDetailResponse,
  type MailListResponse,
} from '@mri/contracts';
import type { ZodType } from 'zod';

/** Carries the server's frozen error envelope so the UI can show a real message. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody,
  ) {
    super(body.message);
    this.name = 'ApiRequestError';
  }

  get retryable(): boolean {
    return this.body.retryable;
  }
}

async function request<T>(
  path: string,
  schema: ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(path, init);
  const raw: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsed = ApiErrorSchema.safeParse(raw);
    throw new ApiRequestError(
      response.status,
      parsed.success
        ? parsed.data.error
        : { code: 'internal_error', message: 'Unexpected server error.', retryable: false },
    );
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiRequestError(response.status, {
      code: 'internal_error',
      message: 'The server returned an unexpected response shape.',
      retryable: false,
    });
  }
  return parsed.data;
}

export const api = {
  health: (): Promise<HealthResponse> => request(API_ROUTES.health, HealthResponseSchema),

  listMails: (): Promise<MailListResponse> => request(API_ROUTES.mails, MailListResponseSchema),

  getMail: (id: string): Promise<MailDetailResponse> =>
    request(API_ROUTES.mail(id), MailDetailResponseSchema),

  createFromPaste: (text: string): Promise<CreateMailResponse> =>
    request(API_ROUTES.mails, CreateMailResponseSchema, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: 'paste', text }),
    }),

  createFromFile: (file: File): Promise<CreateMailResponse> => {
    const form = new FormData();
    form.append('file', file);
    // No content-type header: the browser sets the multipart boundary.
    return request(API_ROUTES.mails, CreateMailResponseSchema, { method: 'POST', body: form });
  },

  reanalyze: (id: string): Promise<CreateMailResponse> =>
    request(API_ROUTES.reanalyze(id), CreateMailResponseSchema, { method: 'POST' }),

  retry: (id: string): Promise<CreateMailResponse> =>
    request(API_ROUTES.retry(id), CreateMailResponseSchema, { method: 'POST' }),

  graph: (): Promise<GraphResponse> => request(API_ROUTES.graph, GraphResponseSchema),
};
