# BE-2 Process Log — AI Pipeline

**Owner / Role:** BE-2 (AI Pipeline Engineer)
**Tool / Model:** Antigravity / Gemini Helium (High)
**Baseline:** `98137ecd5e9024798888999e160f5b8419b7fa56` (`Phase 0 - Architecture, contracts and project scaffolding`)
**Branch:** `feature/ai-pipeline`
**Scope (from `docs/CONTRACT_FREEZE.md` §3):**
- `server/src/llm/**`
- `server/src/agents/**`
- `server/src/pipeline/**`
- `server/test/llm.test.ts`
- `server/test/agents.test.ts`
- `server/test/pipeline.test.ts`
- `docs/process/be-2.md`

---

## 2026-12-30T09:34:15+02:00 — Implement BE-2 AI pipeline

**Prompt received (verbatim):**
> You are BE-2, the AI Pipeline Engineer.
>
> Read AGENTS.md, docs/candidate_task_brief.md and
> docs/CONTRACT_FREEZE.md.
>
> Retrieve your detailed assignment using:
> git --no-pager show origin/docs/agent-workflow:docs/IMPLEMENTATION_HANDOFF.md
>
> Follow the common instructions, coordination decisions
> and BE-2 assignment.
>
> Implement:
> - LLM provider abstraction and Groq integration.
> - Extraction Agent (Agent A).
> - Risk & Graph Agent (Agent B).
> - Pipeline Orchestrator.
> - Structured output validation.
> - Retry, timeout and failure handling.
> - Explicit fixture and unavailable modes.
>
> Run npm ci and use deterministic test providers.
> Live API integration will be tested separately.
>
> Work autonomously within your assigned scope.
> Respect frozen contracts and file ownership.
> Do not modify shared contracts or other agents' files.
>
> Write and run relevant automated tests and type checks.
>
> Document your actual work in docs/process/be-2.md,
> including prompts, decisions, corrections and test results.
>
> Commit your changes locally. Do not merge or push.
> Report completion, tests and any blockers.

**Changed files:**
- `server/src/llm/jsonSalvage.ts` — strict-first `parseModelJson()` with one bounded fence-strip + balanced top-level `{...}` recovery (string/escape aware) and `InvalidModelJsonError` (never echoes raw model output).
- `server/src/llm/nullProvider.ts` — `NullProvider` (`configured: false`, `mode: 'unavailable'`, throws `LlmError('not_configured')`).
- `server/src/llm/openaiCompat.ts` — `OpenAICompatProvider` for Groq and Ollama (single `fetch` call, no hidden retries, `temperature: 0`, `response_format: { type: 'json_object' }`, timeout via `AbortController`, streamed byte cap `LLM_MAX_RESPONSE_BYTES`, `Retry-After` parsing capped at `LLM_MAX_RETRY_AFTER_MS`, safe HTTP status classification, error-body `error.code` check for retired models, best-effort response body cleanup).
- `server/src/llm/fixtureProvider.ts` — explicit opt-in `FixtureProvider` reading `FixtureFileSchema`, returning `mode: 'fixture'` on exact `fixtureKey` + `operation` match, throwing `LlmError('fixture_miss')` on missing file, invalid file, unknown key, or operation mismatch.
- `server/src/llm/index.ts` — `createLlmProvider()` factory selecting `NullProvider`, `FixtureProvider`, or `OpenAICompatProvider` from frozen `config.llm` (also treating whitespace-only Groq keys as unconfigured).
- `server/src/agents/prompts.ts` — versioned `PROMPT_VERSION = '1.0.0'`, distinct `EXTRACTION_SYSTEM_PROMPT` and `RISK_SYSTEM_PROMPT` (both mention `JSON` for Groq `json_object` mode), untrusted-input delimiter builders (`<UNTRUSTED_EMAIL_DATA>` and `<UNTRUSTED_EXTRACTION_DATA>`) that enforce `MAX_BODY_CHARS_TO_MODEL`, `MAX_ATTACHMENT_CHARS_TO_MODEL`, and `MAX_ATTACHMENTS_TO_MODEL` without mutating stored `CanonicalMail`, close-tag escaping, and SHA-256 `computeFixtureKey()`.
- `server/src/agents/index.ts` — `executeExtractionAgent`/`runExtractionAgent` and `executeRiskAgent`/`runRiskAgent`, `InvalidModelOutputError` (path/code-only issue list), `parseModelJson` integration, `normalizeRiskCandidate()` before `RiskAssessmentSchema.safeParse()`.
- `server/src/pipeline/index.ts` — `createPipeline()` worker (concurrency 1) and `processOne()`, single `runWithRetry()` policy capped at `LLM_MAX_RETRIES` (1) per stage for transient `LlmError` or `InvalidModelOutputError` only, per-attempt timeout, capped `Retry-After` sleep, immediate `saveExtraction()` before Agent B, `unassessed` handling for unconfigured provider and `fixture_miss`, persistence error handling preserving Agent A, graceful shutdown abort handling (leaves in-flight run for boot recovery rather than marking it failed), and drain-loop guard against tight-looping on unexpected storage errors.
- `server/test/llm.test.ts` — 20 deterministic tests for `parseModelJson`, `parseRetryAfterMs`, `OpenAICompatProvider`, `FixtureProvider`, `NullProvider`, and `createLlmProvider` env selection.
- `server/test/agents.test.ts` — 9 deterministic tests for prompt framing, truncation without mutation, prompt-injection delimiter escaping, fixture keys, Agent A, and Agent B validation/normalization.
- `server/test/pipeline.test.ts` — 13 deterministic tests covering the state machine, call counts, retries, timeouts, 429 `Retry-After`, permanent errors, unconfigured/fixture modes, persistence failure, serial concurrency-1 draining, and prompt-injection handling.

**Key decisions & corrections during implementation:**
- **PowerShell / sandbox environment adjustments:**
  - `npm ci` failed because PowerShell execution policy blocks `npm.ps1`; switched to `npm.cmd`.
  - `git` inside the sandbox failed with `fatal: not a git repository: (NULL)` because the worktree `.git` file points to `C:/Projects/Stargo/MailRiskIntelligence/.git/worktrees/MRI-pipeline` outside the sandbox; ran git commands with `BypassSandbox: true`.
  - `npm.cmd ci` failed twice in the sandbox with `EPERM: operation not permitted, symlink` while linking workspace `@mri/web`; ran `npm.cmd ci` once with `BypassSandbox: true` and it succeeded.
- **Frozen-file discipline:** Zero edits to `shared/**`, `server/src/ports/**`, `server/schema.sql`, `server/src/config.ts`, `server/src/errors.ts`, `server/src/index.ts`, any `package.json`, `tsconfig*.json`, or other agents' files.
- **Hardening edits after initial test pass:**
  - Added best-effort `response.body?.cancel()` in `OpenAICompatProvider.throwForHttpError()` to prevent keep-alive connection leaks on non-2xx responses.
  - Added `failedInDrain` per-drain-burst guard in `MailPipeline.drain()` so an unexpected storage throw during `processOne()` cannot busy-spin the worker.
  - Added `createLlmProvider()` env-selection test covering missing key, whitespace-only key, `fixture`, and `ollama`.
- **Untrusted-input framing:** Mail payloads and extraction payloads are JSON-serialized inside `<UNTRUSTED_EMAIL_DATA>` / `<UNTRUSTED_EXTRACTION_DATA>` in the `user` message only, with closing tag tokens escaped (`<\/...>`). System prompts never include mail content.
- **Fixture key binding:** `computeFixtureKey` hashes `[operation, PROMPT_VERSION, CONTRACT_VERSION, system, user]` with SHA-256 so any change to prompts, contract version, operation, or exact email/extraction content forces a `fixture_miss` rather than replaying a stale recording.
- **Provenance on `fixture_miss`:** `saveUnassessed` records `provenance.mode = 'unavailable'` because no assessment was produced; successful fixture replay records `provenance.mode = 'fixture'`. Invalid JSON returned by a fixture recording fails with `provenance.mode = 'fixture'` (honest attribution to the fixture output).

**Observed deterministic test outcomes (call counts & terminal states):**

| Scenario | Agent A calls | Agent B calls | Terminal status | Error code | Retryable | Extraction preserved |
| --- | ---: | ---: | --- | --- | --- | --- |
| Happy path | 1 | 1 | `completed` | — | — | Yes |
| Invalid JSON from Agent A | 2 | 0 | `failed` | `invalid_model_output` | `true` | N/A |
| Invalid dangling edge from Agent B | 1 | 2 | `failed` | `invalid_model_output` | `true` | Yes |
| Permanent B error (`model_unavailable`) | 1 | 1 | `failed` | `llm_model_unavailable` | `false` | Yes |
| Provider timeout on A | 2 | 0 | `failed` | `llm_timeout` | `true` | N/A |
| Pipeline-level timeout on hanging provider | 2 | 0 | `failed` | `llm_timeout` | `true` | N/A |
| 429 with `Retry-After: 15s` (capped to 5s), then ok | 2 | 1 | `completed` | — | — | Yes |
| Permanent A error (`auth`, `invalid_request`, `response_too_large`) | 1 | 0 | `failed` | `llm_auth_error` / `llm_invalid_request` / `llm_response_too_large` | `false` | N/A |
| Unconfigured / missing key (`NullProvider`) | 0 | 0 | `unassessed` | `not_configured` | `false` | N/A |
| Fixture miss on A | 1 | 0 | `unassessed` | `fixture_miss` | `false` | N/A |
| Fixture hit | 1 | 1 | `completed` | — | — | Yes (`mode: 'fixture'`) |
| Persistence throws on `saveAssessment` | 1 | 1 | `failed` | `persistence_error` | `false` | Yes |

**Commands actually run:**
```text
$ git --no-pager show origin/docs/agent-workflow:docs/IMPLEMENTATION_HANDOFF.md
(exited 0; failed once inside sandbox due to external worktree gitdir, succeeded unsandboxed)

$ npm ci
(failed: PowerShell execution policy blocked npm.ps1)

$ npm.cmd ci  (sandbox attempt 1)
(failed: EPERM symlink C:\Projects\Stargo\MRI-pipeline\web -> node_modules\@mri\web)

$ node -v; npm.cmd ci  (sandbox attempt 2)
v24.19.0
(failed: EPERM symlink C:\Projects\Stargo\MRI-pipeline\web -> node_modules\@mri\web)

$ npm.cmd ci  (unsandboxed)
added 332 packages, and audited 336 packages in 11s
(known esbuild allow-scripts warning per CONTRACT_FREEZE §12)

$ npm.cmd run typecheck --workspace server; npm.cmd test --workspace server  (before hardening edits)
> tsc --noEmit
Test Files  4 passed (4)
     Tests  49 passed (49)
  Duration  1.20s

$ npm.cmd run typecheck --workspace server; npm.cmd test --workspace server  (after hardening edits)
> tsc --noEmit
Test Files  4 passed (4)
     Tests  50 passed (50)
  Duration  1.26s
```

**Assumptions:**
- `LLM_MAX_RETRIES` (1) applies per LLM stage call (max 2 attempts for Agent A, max 2 attempts for Agent B), matching `CONTRACT_FREEZE.md` §5 and §11.
- `FixtureFileSchema` wraps entries under `{ contractVersion?, promptVersion?, entries: Record<string, { text, provider?, model?, operation? }> }`.
- `data/llm_fixtures.json` does not exist yet on this branch; Phase 4 records real responses once a Groq key is configured.

**Limitations / known gaps:**
- Live Groq API and local Ollama calls were **not** executed in this lane (left to integration per assignment).
- `server/src/llm/openaiCompat.ts` sends `response_format: { type: 'json_object' }` by default (configurable via constructor option `jsonMode`); verify against the chosen Groq/Ollama model during live smoke testing.
- `server/src/config.ts` validates `LLM_API_KEY` with `z.string().min(1).optional()`; architect should verify blank `LLM_API_KEY=` in `.env` during integration (BE-2 also guards blank/whitespace keys inside `createLlmProvider()`).

**Blockers / contract-change requests:**
- None.
