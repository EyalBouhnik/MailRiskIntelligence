/**
 * OWNER: BE-2 (LLM transport).
 *
 * Factory selecting the single active LLM provider from frozen config:
 *  - `off`     -> NullProvider (`configured: false`)
 *  - `fixture` -> FixtureProvider (explicit opt-in; misses throw `fixture_miss`)
 *  - `groq`    -> OpenAICompatProvider when API key is non-blank, else NullProvider
 *  - `ollama`  -> OpenAICompatProvider (no key required)
 *
 * JSON handling lives in jsonSalvage.ts, not here: a provider returns raw text.
 */
import type { LlmProvider } from '../ports/index.js';
import { config } from '../config.js';
import { FixtureProvider } from './fixtureProvider.js';
import { NullProvider } from './nullProvider.js';
import { OpenAICompatProvider } from './openaiCompat.js';

export { FixtureProvider, FixtureEntrySchema, FixtureFileSchema } from './fixtureProvider.js';
export type { FixtureEntry, FixtureFile } from './fixtureProvider.js';
export { NullProvider } from './nullProvider.js';
export { OpenAICompatProvider, parseRetryAfterMs } from './openaiCompat.js';
export type { OpenAICompatProviderOptions } from './openaiCompat.js';
export { parseModelJson, InvalidModelJsonError } from './jsonSalvage.js';
export type { JsonParseResult } from './jsonSalvage.js';

export function createLlmProvider(): LlmProvider {
  const { provider, baseUrl, model, apiKey, configured } = config.llm;

  if (provider === 'off') {
    return new NullProvider('off', null, 'LLM processing is disabled (LLM_PROVIDER=off).');
  }

  if (provider === 'fixture') {
    return new FixtureProvider(config.fixtureFile);
  }

  if (provider === 'groq') {
    const trimmedKey = apiKey?.trim() ?? '';
    if (!configured || trimmedKey.length === 0 || !baseUrl) {
      return new NullProvider(
        'groq',
        null,
        'Groq API key is not configured. Set LLM_API_KEY to enable assessment.',
      );
    }
    return new OpenAICompatProvider({
      name: 'groq',
      baseUrl,
      model,
      apiKey: trimmedKey,
    });
  }

  if (provider === 'ollama') {
    if (!baseUrl) {
      return new NullProvider('ollama', null, 'Ollama base URL is not configured.');
    }
    return new OpenAICompatProvider({
      name: 'ollama',
      baseUrl,
      model,
      // A Groq key may still be present after switching to local inference.
      apiKey: null,
    });
  }

  return new NullProvider(String(provider), null, 'No LLM provider is configured.');
}
