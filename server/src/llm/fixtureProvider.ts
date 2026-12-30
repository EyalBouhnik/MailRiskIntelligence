/**
 * OWNER: BE-2. Explicit, opt-in fixture replay provider.
 *
 * Replays recorded real LLM responses from data/llm_fixtures.json keyed by
 * LlmRequest.fixtureKey. A miss ALWAYS throws LlmError('fixture_miss') so the
 * pipeline marks the mail `unassessed` instead of fabricating an assessment.
 */
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { LlmProvider, LlmRequest, LlmResponse } from '../ports/index.js';
import { LlmError } from '../ports/index.js';

export const FixtureEntrySchema = z.object({
  text: z.string(),
  provider: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  operation: z.enum(['extraction', 'assessment']).optional(),
});
export type FixtureEntry = z.infer<typeof FixtureEntrySchema>;

export const FixtureFileSchema = z.object({
  contractVersion: z.string().optional(),
  promptVersion: z.string().optional(),
  entries: z.record(z.string(), FixtureEntrySchema),
});
export type FixtureFile = z.infer<typeof FixtureFileSchema>;

export class FixtureProvider implements LlmProvider {
  readonly name = 'fixture';
  readonly model: string | null = null;
  readonly mode = 'fixture' as const;
  readonly configured = true;

  private loaded: { ok: true; data: FixtureFile } | { ok: false; reason: string } | null = null;

  constructor(private readonly fixturePath: string) {}

  private loadFixtures(): { ok: true; data: FixtureFile } | { ok: false; reason: string } {
    if (this.loaded !== null) return this.loaded;

    let raw: string;
    try {
      raw = readFileSync(this.fixturePath, 'utf8');
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      this.loaded = {
        ok: false,
        reason:
          code === 'ENOENT'
            ? 'Fixture recording file was not found.'
            : 'Fixture recording file could not be read.',
      };
      return this.loaded;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      this.loaded = { ok: false, reason: 'Fixture recording file is not valid JSON.' };
      return this.loaded;
    }

    const validated = FixtureFileSchema.safeParse(parsedJson);
    if (!validated.success) {
      this.loaded = { ok: false, reason: 'Fixture recording file did not match expected format.' };
      return this.loaded;
    }

    this.loaded = { ok: true, data: validated.data };
    return this.loaded;
  }

  async complete(request: LlmRequest, signal: AbortSignal): Promise<LlmResponse> {
    if (signal.aborted) {
      throw new LlmError('transient', 'LLM request was aborted.');
    }

    const store = this.loadFixtures();
    if (!store.ok) {
      throw new LlmError('fixture_miss', store.reason);
    }

    const entry = store.data.entries[request.fixtureKey];
    if (!entry) {
      throw new LlmError(
        'fixture_miss',
        'No recorded fixture response matches this mail content.',
      );
    }

    if (entry.operation !== undefined && entry.operation !== request.operation) {
      throw new LlmError(
        'fixture_miss',
        'Recorded fixture entry does not match the requested operation.',
      );
    }

    return {
      text: entry.text,
      mode: 'fixture',
      provider: entry.provider ?? 'fixture',
      model: entry.model ?? null,
    };
  }
}
