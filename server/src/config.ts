/**
 * ARCHITECT-OWNED. Environment parsing. No secret is ever logged or returned by the API.
 *
 * Provider configuration is deliberately generic: Groq and Ollama are both
 * OpenAI-compatible, so one base URL + model + optional key covers both.
 */
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const here = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(here, '../..');

dotenv.config({ path: resolve(REPO_ROOT, '.env'), quiet: true });

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  /**
   * `groq`    - live calls to the Groq free tier (default).
   * `ollama`  - live calls to a local Ollama server.
   * `fixture` - replay recorded responses. MUST be set explicitly; never a silent default.
   * `off`     - no AI at all; every mail becomes `unassessed`.
   */
  LLM_PROVIDER: z.enum(['groq', 'ollama', 'fixture', 'off']).default('groq'),
  LLM_BASE_URL: z.string().url().optional(),
  GROQ_MIN_INTERVAL_MS: z.coerce.number().int().min(0).max(120_000).default(15_000),
  LLM_MODEL: z.string().min(1).default('openai/gpt-oss-20b'),
  LLM_API_KEY: z.string().optional().transform((key) => key?.trim() || undefined),

  DATABASE_PATH: z.string().default('./data/mail-risk.sqlite'),
  SEED_FILE: z.string().default('./data/mock_mailbox_data.json'),
  FIXTURE_FILE: z.string().default('./data/llm_fixtures.json'),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n${issues.join('\n')}`);
}
const env = parsed.data;

const DEFAULT_BASE_URLS: Record<string, string> = {
  groq: 'https://api.groq.com/openai/v1',
  ollama: 'http://localhost:11434/v1',
};

/** Groq needs a key; Ollama and fixture mode do not. */
const needsApiKey = env.LLM_PROVIDER === 'groq';

export const config = {
  port: env.PORT,
  nodeEnv: env.NODE_ENV,
  databasePath: resolve(REPO_ROOT, env.DATABASE_PATH),
  seedFile: resolve(REPO_ROOT, env.SEED_FILE),
  fixtureFile: resolve(REPO_ROOT, env.FIXTURE_FILE),
  llm: {
    minIntervalMs: env.LLM_PROVIDER === 'groq' ? env.GROQ_MIN_INTERVAL_MS : 0,
    provider: env.LLM_PROVIDER,
    baseUrl: env.LLM_BASE_URL ?? DEFAULT_BASE_URLS[env.LLM_PROVIDER] ?? null,
    model: env.LLM_MODEL,
    apiKey: env.LLM_API_KEY ?? null,
    /** False means: start normally, serve the inbox, mark every mail `unassessed`. */
    configured: env.LLM_PROVIDER !== 'off' && (!needsApiKey || Boolean(env.LLM_API_KEY)),
  },
} as const;

export type AppConfig = typeof config;

/** Safe to log and to return from /api/health. Contains no secret. */
export function describeLlmConfig(): string {
  if (config.llm.provider === 'off') return 'disabled (LLM_PROVIDER=off)';
  if (!config.llm.configured) return `${config.llm.provider} (no API key - mails will be unassessed)`;
  return `${config.llm.provider} / ${config.llm.model}`;
}
