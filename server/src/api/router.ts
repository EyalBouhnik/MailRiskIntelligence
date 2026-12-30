import { Router, type ErrorRequestHandler, type Request, type Response } from 'express';
import multer from 'multer';
import {
  API_ROUTES, CONTRACT_VERSION, CreateMailPasteRequestSchema, isTerminalStatus,
  MAX_PASTE_CHARS, MAX_UPLOAD_BYTES, type CanonicalMail, type CreateMailResponse,
  type HealthResponse, type MailListResponse,
} from '@mri/contracts';
import type { LlmProvider, Pipeline, StorageRepo } from '../ports/index.js';
import { AppError, sendError } from '../errors.js';
import { config } from '../config.js';
import { fromPastedText, fromUpload } from '../ingestion/index.js';

export interface ApiDeps {
  storage: StorageRepo;
  pipeline: Pipeline;
  provider: LlmProvider;
}

const file = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 1 },
}).single('file');

async function readMail(req: Request, res: Response): Promise<CanonicalMail> {
  if (req.get('content-length') === '0' || (!req.get('content-length') && !req.get('transfer-encoding'))) {
    throw new AppError('empty_input', 'Paste a message or choose a file.');
  }
  if (req.is('application/json')) {
    if (req.body?.text === '' || req.body == null || Object.keys(req.body).length === 0) {
      throw new AppError('empty_input', 'Paste a message.');
    }
    if (typeof req.body.text === 'string' && req.body.text.length > MAX_PASTE_CHARS) {
      throw new AppError('payload_too_large', 'Shorten the pasted message or upload a file.');
    }
    const parsed = CreateMailPasteRequestSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError('validation_error', 'Provide source "paste" and a text string.');
    return fromPastedText(parsed.data.text);
  }
  if (!req.is('multipart/form-data')) {
    throw new AppError('unsupported_media_type', 'Send JSON or a multipart file upload.');
  }

  await new Promise<void>((resolve, reject) => {
    file(req, res, (error: unknown) => {
      if (!error) return resolve();
      if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
        return reject(new AppError('payload_too_large', 'Upload a file of 2 MiB or less.'));
      }
      reject(new AppError('validation_error', 'Upload one file in the field named "file".'));
    });
  });
  if (!req.file) throw new AppError('empty_input', 'Choose a file.');
  return fromUpload({
    filename: req.file.originalname, mimeType: req.file.mimetype, bytes: req.file.buffer,
  });
}

// The shared URL builders encode the colon in an Express path parameter.
const byId = (route: (id: string) => string) => route(':id').replace(encodeURIComponent(':id'), ':id');

export function createApiRouter({ storage, pipeline, provider }: ApiDeps): Router {
  const router = Router();

  router.get(API_ROUTES.health, (_req, res) => {
    const body: HealthResponse = {
      status: 'ok',
      contractVersion: CONTRACT_VERSION,
      llm: {
        configured: provider.configured,
        mode: provider.mode,
        provider: config.llm.provider === 'off' ? null : config.llm.provider,
        model: provider.model,
      },
      storage: {
        mailCount: storage.countMails(),
        seeded: storage.getStatus('E001') !== null,
      },
    };
    res.json(body);
  });

  router.get(API_ROUTES.mails, (_req, res) => {
    const body: MailListResponse = {
      mails: storage.listMailSummaries(), processing: storage.hasActiveRuns(),
    };
    res.json(body);
  });

  router.get<{ id: string }>(byId(API_ROUTES.mail), (req, res) => {
    const record = storage.getMail(req.params.id);
    if (!record) throw new AppError('not_found', 'Message not found.');
    res.json(record);
  });

  function accepted(res: Response, id: string): void {
    pipeline.notify();
    res.status(202).json({ id, status: 'queued' } satisfies CreateMailResponse);
  }

  router.post(API_ROUTES.mails, async (req, res) => {
    const mail = await readMail(req, res);
    if (!storage.insertMail(mail)) throw new AppError('conflict', 'Message already exists.');
    accepted(res, mail.id);
  });

  router.post<{ id: string }>(byId(API_ROUTES.retry), (req, res) => {
    const { id } = req.params;
    const status = storage.getStatus(id);
    if (!status) throw new AppError('not_found', 'Message not found.');
    // A retry replaces the current run. Never discard a completed assessment.
    if (status === 'completed') throw new AppError('conflict', 'This message already has an assessment.');
    if (!isTerminalStatus(status)) throw new AppError('conflict', 'This message is already being processed.');
    storage.setStatus(id, 'queued');
    accepted(res, id);
  });

  router.post<{ id: string }>(byId(API_ROUTES.reanalyze), (req, res) => {
    const { id } = req.params;
    if (!storage.getStatus(id)) throw new AppError('not_found', 'Message not found.');
    if (!provider.configured) throw new AppError('conflict', 'Configure an AI provider before re-analyzing.');
    storage.queueReanalysis(id);
    accepted(res, id);
  });

  // The optional aggregate graph is gated on the Phase 4 integration checks.
  router.get(API_ROUTES.graph, (_req, res) => {
    sendError(res, new AppError('not_found', 'Aggregate graph is not enabled.'));
  });

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof AppError) return sendError(res, error);
    if (error instanceof URIError) return sendError(res, new AppError('validation_error', 'Invalid message ID.'));
    sendError(res, new AppError('internal_error', 'Could not complete the mailbox request.'));
  };
  router.use(handleError);
  return router;
}
