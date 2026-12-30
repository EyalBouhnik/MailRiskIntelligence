# AI-assisted development process

This is a living record of actual work, not a retrospective fiction. Enter new events when they occur. Do not imply an agent ran, a test passed, or a candidate made a correction unless that happened.

## Candidate intent and initial planning (2026-12-24)
- Candidate shared the xEngineer role description, task brief and mock mailbox data with ChatGPT.
- Candidate confirmed the full-stack/pipeline-focused evaluation track.
- ChatGPT summarized the assignment and proposed a modular monolith, chained extraction and risk agents, React/TypeScript, Express/TypeScript, SQLite, Groq, validation, bounded failures, testing and a potential graph.
- Candidate asked what Groq was; ChatGPT explained that it is distinct from Grok and proposed using it as the model-serving provider.
- Candidate requested moving forward; ChatGPT prepared this starter package and proposed architecture/plan. As of that date no product implementation, autonomous coding-agent execution, live LLM call or verification test had occurred. (Scaffolding followed on 2026-12-25; see Phase 0 below. No live LLM call has been made as of that entry either.)
- Technology choices are proposals until explicitly approved by the candidate. Time spent on this planning session has not been measured.

## Architecture review handoff (2026-12-24, Claude Code / Claude Opus 5)

First agent handoff executed, following the prompt drafted in PLAN.md ("First agent handoff"). Verbatim prompt as issued by the candidate:

> You are the Lead Architect for the MailRiskIntelligence project.
>
> Read all the project planning documents, AGENTS.md, the original assignment brief, and the mock mailbox data.
>
> Review the proposed architecture critically against the assignment requirements, evaluation criteria, and 5–6 hour time box.
>
> Identify gaps, risks, unnecessary complexity, and improvements. Propose clear module boundaries, shared contracts, and an implementation plan suitable for multiple coding agents working in parallel.
>
> Do not implement any application code yet.
>
> Present your recommendations for my approval.

Followed by: "Save your complete architecture review and recommendations to docs/ARCHITECTURE_REVIEW.md. Also update PROCESS.md with the actual prompt, activities and results of this architecture review."

**What the agent actually did:** read `docs/candidate_task_brief.md`, `ARCHITECTURE.md`, `PLAN.md`, `AGENTS.md`, `PROCESS.md`, `README.md`, `.gitignore` and `data/mock_mailbox_data.json`; checked the local toolchain (`node -v` → v24.19.0, `npm -v` → 11.17.0) and `git log`; produced the review in chat and then wrote it to `docs/ARCHITECTURE_REVIEW.md`. No application code, scaffold, dependency install, build, test or LLM call was performed — the prompt excluded implementation.

**Main findings** (full detail in `docs/ARCHITECTURE_REVIEW.md`): seven gaps against the brief (PROCESS.md scheduled too late to be credible; no design/accessibility budget despite mobile usability being core spec; weak no-key demo story; 20 serialised LLM calls on first-run seeding; no JSON-salvage helper for fenced/prose-wrapped model output; no input size ceiling; graph bonus with no time slot or gate), six cut/decide items (retry history, startup recovery, workspace build graph, single OpenAI-compatible provider adapter covering both Groq and Ollama, keep Cytoscape, cross-email reasoning as explicit non-goal), six ranked risks (PDF extraction as the top time sink, stale Groq model id, native SQLite build failure on the grader's machine, shared-file collisions between parallel agents, no live smoke test without a key, Phase 0 underbudgeted), plus frozen API/storage/status contracts, a file-ownership table for five agent lanes, a revised seven-phase schedule and a 14-test minimum set.

**Candidate review status:** not yet given. Recommendations are proposals; `ARCHITECTURE.md` and `PLAN.md` are unchanged pending approval. Three questions are open for the candidate (Groq key availability, track confirmation, whether implementation agents run in parallel sessions) — see section 7 of the review.

## Candidate approval and corrections (2026-12-25)

The candidate approved the architecture review and answered the three open questions:

1. **Track confirmed:** full-stack / pipeline-focused.
2. **Provider:** Groq is primary; API key setup is handled separately and **scaffolding
   was explicitly not to block on it**.
3. **Parallelism:** multiple independent coding agents will work in parallel.

Six refinements were imposed on top of the review. Three of them changed the design
rather than merely confirming it:

- **Fixture mode must be explicitly enabled and clearly labelled; never fabricate
  analysis for new emails.** This tightened the review's proposal: a fixture *miss* is
  now a hard error (`LlmError('fixture_miss')`, never retried) that sends the mail to
  `unassessed`. A new email in fixture mode can never receive a synthesised assessment.
- **Prefer strict JSON parsing before controlled recovery.** The review proposed a
  salvage helper; the candidate fixed its order of operations — `JSON.parse` on the raw
  response first, recovery only on failure, no field repair ever. `parseModelJson` now
  returns `{ value, salvaged }` so a clean response is distinguishable from a salvaged one.
- **Never merge entities using partial account numbers.** This is a **correction to the
  review**, which had claimed the E004 ↔ E009 Northgate invoice-fraud pattern would
  surface by merging account entities. Those accounts are identified only by their last
  four digits, so merging them would have been exactly the unsafe inference the rest of
  the design avoids. Corrected rule: accounts aggregate only on a full normalised value
  of at least 8 digits (`MIN_FULL_ACCOUNT_DIGITS`); partial or masked values get a NULL
  canonical key and are never merged. The pattern still surfaces — both mails resolve to
  the same *organization* node, which links to two distinct account nodes. Recorded in
  `docs/CONTRACT_FREEZE.md` §8 with the correction noted inline.

The remaining three confirmed existing positions: preserve valid Agent A output when
Agent B fails, keep the implementation inside the assignment scope, and correct the time
estimates so that candidate time and aggregate agent execution time are reported as two
separate numbers (now the "Two different clocks" section of PLAN.md).

## Phase 0 — contract freeze and scaffolding (2026-12-25, Claude Code / Claude Opus 5)

Authorised scope: update ARCHITECTURE.md and PLAN.md, initialise the TypeScript project,
configure dependencies and scripts, define shared Zod contracts, the API contract and the
SQLite schema, create interface stubs, create `.env.example`, establish file ownership,
and verify the scaffold builds and typechecks. Explicitly excluded: business logic, AI
agents, ingestion logic and frontend features.

**Built:** npm workspaces (`shared`, `server`, `web`); `@mri/contracts` as a source-only
package (8 modules, ~40 exported schemas/types); `server/schema.sql` (4 tables, FKs,
CHECK constraints, partial index on `canonical_key`); three frozen port interfaces
(`StorageRepo`, `LlmProvider`, `Pipeline`); architect-owned `config.ts`, `errors.ts`,
composition root and typed web API client; frozen `tokens.css`; stubs for all six
implementation modules; `.env.example`; `docs/CONTRACT_FREEZE.md`; `docs/process/`.

**Stubs throw rather than pretend.** Every unimplemented function throws
`NOT_IMPLEMENTED: <name> (owner: <agent>)`, so a missing implementation cannot be
mistaken for working behaviour. The four storage methods needed for the process to boot
are explicit no-ops, marked as placeholder-only.

**Two real problems hit and fixed during verification**, both recorded here because they
changed the dependency set:

1. `vite.config.ts` failed to typecheck — a `/// <reference types="vitest/config" />`
   with `defineConfig` imported from `vite` does not augment the config type. Fixed by
   importing `defineConfig` from `vitest/config`.
2. Vitest 2.1.9 installed its own nested Vite 5 alongside Vite 6, producing a structural
   type mismatch between two copies of `UserConfig`. Fixed by upgrading both workspaces
   to Vitest 3.2.7, which resolves against the hoisted Vite 6.

**Not blocked on the Groq key, as instructed.** The scaffold boots with no key and
reports `"configured": false` with mode `unavailable` — the honest fallback path rather
than a crash.

## Agent activity log (append as work occurs)
| Timestamp | Tool / agent | Prompt or artifact reference | Result / changes | Candidate review or correction | Evidence |
| --- | --- | --- | --- | --- | --- |
| 2026-12-24 ~23:45–23:52 JST | Claude Code (Claude Opus 5), Lead Architect role | Candidate prompt quoted in full above; derived from the "First agent handoff" prompt in PLAN.md | Read all planning docs, brief and fixture; no code written. Created `docs/ARCHITECTURE_REVIEW.md` (7 gaps, 6 simplifications, 6 ranked risks, frozen contracts, ownership table, revised plan, 14-test minimum). Appended this PROCESS.md entry. | **Approved 2026-12-25** with six refinements; one substantive correction (partial account numbers must never be a merge key) | `docs/ARCHITECTURE_REVIEW.md`; read-only tool calls only; `node -v` = v24.19.0, `npm -v` = 11.17.0 |
| 2026-12-25 ~00:00–00:35 JST | Claude Code (Claude Opus 5), Lead Architect role | Candidate approval message: "Architecture review approved with the following decisions and adjustments… Proceed with Phase 0: Contract Freeze and Scaffolding… Stop after Phase 0" | Phase 0 scaffold complete: workspaces, contracts, schema, ports, stubs, config, tokens, `.env.example`, `docs/CONTRACT_FREEZE.md`; ARCHITECTURE.md → v0.2 (approved); PLAN.md rewritten with split time accounting. No business logic, agents, ingestion or UI features. | Pending — presented for review | `npm run typecheck` clean across 3 workspaces; `npm test` 9 passed; `npm run build` 144 kB bundle; server booted and `/api/health` returned `configured:false`, stub route returned the frozen error envelope, unknown route returned 404 |

For each substantial handoff capture the actual prompt or exported agent plan, assigned scope, decisions/changes, how output was checked, and any corrective follow-up. Store long logs in docs/process/ if useful; redact keys and sensitive data.

## Decision log
| Decision | Alternatives | Reason / tradeoff | Approved by / when |
| --- | --- | --- | --- |
| Modular monolith | Microservices, agent framework | Reduce coordination and deployment complexity within timebox | Candidate, 2026-12-25 |
| TypeScript front/back | Python/FastAPI backend | Shared contracts and one language | Candidate, 2026-12-25 |
| Groq as primary provider, model configurable | Local or alternative free provider | Brief-supported free-tier option; `LLM_MODEL` env + `/api/health` guard against a retired model id | Candidate, 2026-12-25 |
| Explicit unassessed fallback | Default low/none score, fabricated mock results | Avoid false risk conclusions when AI is unavailable | Candidate, 2026-12-25 |
| Single OpenAI-compatible provider adapter | Separate Groq and Ollama clients; Gemini adapter | One adapter (base URL + model + optional key) covers two of the three free options in the brief; Gemini is not OpenAI-compatible | Candidate, 2026-12-25 |
| `node:sqlite` over `better-sqlite3` | better-sqlite3, JSON file | Built into Node ≥22.5, nothing to compile, so a reviewer's `npm install` cannot fail on a native build; cost is a Node version floor. Confirmed in Phase 0: install completed with no native build step | Candidate, 2026-12-25 |
| Recorded-fixture provider, explicitly enabled and labelled | Only the unassessed fallback; hand-written mock responses | Serves tests, key-less reviewers and the brief's "API unavailable when we run it" question with one mechanism. Candidate tightened it: a fixture miss is a hard error, never a synthesised answer | Candidate, 2026-12-25 |
| Strict `JSON.parse` first, bounded recovery only on failure | Salvage-first parsing; tolerant field repair | Candidate refinement. A clean response is never rewritten; a salvaged one is flagged; a broken one is never repaired into a plausible-looking object | Candidate, 2026-12-25 |
| Partial account numbers are never a cross-mail merge key | Merge on last-four digits | Candidate correction to the review. Merging on "ending 6621" would invent a false link between distinct accounts; the organization node surfaces the same pattern safely | Candidate, 2026-12-25 |
| Retry overwrites a single run row, 1:1 with mail | Append-only run history | ARCHITECTURE v0.1 left this undecided; history is scope creep inside the time box | Candidate, 2026-12-25 |
| `unassessed` as a distinct terminal status | Overload `failed` | Makes "never label a failed email none" enforceable in the type system rather than by convention | Candidate, 2026-12-25 |
| Per-agent append-only logs in `docs/process/` | Single PROCESS.md written at the end | The brief grades PROCESS.md explicitly; writing it from memory at the end is weaker and risks retrospective fiction | Candidate, 2026-12-25 |
| Open-but-validated tag and relationship vocabularies | Closed enums; free-form strings | Architect decision in Phase 0. A closed enum makes the model fail on reasonable new categories; a free string lets junk into the graph. Regex-validated form plus a prompted suggested vocabulary | Architect, 2026-12-25 — candidate review pending |
| Vitest 3 instead of Vitest 2 | Stay on Vitest 2 | Forced during Phase 0 verification: Vitest 2.1.9 installs a nested Vite 5 that structurally conflicts with Vite 6 | Architect, 2026-12-25 |

## Test evidence
Record commands, actual outputs or concise result, commit, and known failures.

- 2026-12-24, architecture review session: **no tests exist and none were run.** No scaffold, dependency install, build, typecheck or LLM call has happened. The only commands executed were read-only inspection (`find`, `cat`, `wc`, `git log`) and version checks (`node -v` → v24.19.0, `npm -v` → 11.17.0) on Windows 11 / PowerShell with a Git Bash tool available.

- 2026-12-25, Phase 0 verification. All commands below were actually run and the quoted results are their real output.

| Command | Result |
| --- | --- |
| `npm install` | 334 packages, ~1 min, no native build. npm 11 prints `allow-scripts` warnings for esbuild postinstall; the win32-x64 binary installed correctly and `npx tsx --version` → `tsx v4.23.16` confirms the toolchain works |
| `npm run typecheck` | Clean across all three workspaces (after the two fixes recorded above) |
| `npm test` | **9 passed** — 8 in `server/test/contracts.test.ts`, 1 web smoke test. 0 failed |
| `npm run build` | Typecheck clean; `vite build` → 27 modules, `index.js` 144.11 kB (gzip 46.36 kB) |
| `npm start` + `curl /api/health` | `{"status":"ok","contractVersion":"1.0.0","llm":{"configured":false,"mode":"unavailable","provider":"groq","model":"llama-3.3-70b-versatile"},"storage":{"mailCount":0,"seeded":false}}` |
| `curl /api/mails` | `500` with the frozen envelope: `{"error":{"code":"internal_error","message":"Not implemented yet: GET /api/mails (owner: BE-1).","retryable":false}}` — expected, the handler is an owned stub |
| `curl /api/nope` | `404 {"error":{"code":"not_found","message":"Unknown endpoint.","retryable":false}}` |

  The 8 contract tests prove the semantic guarantees the pipeline depends on: dangling
  relationship endpoints, duplicate entity ids, unknown entity types and self-loops are
  all rejected; `" High "` normalises to a valid level; a missing level is **not**
  invented; `unassessed` is terminal.

  **No LLM call has been made. No live provider has been exercised.** Nothing in the
  pipeline, ingestion, storage or UI is implemented yet.

## Actual time spent

Two separate numbers, per the candidate's instruction — see "Two different clocks" in
PLAN.md. **Candidate focused time** is the honest answer to the brief's question.
**Agent execution time** is aggregate model wall-clock; it is largely parallel, so it is
neither a substitute for the candidate figure nor additive to it.

| Session | Date | Window | Candidate focused | Agent execution | Notes |
| --- | --- | --- | ---: | ---: | --- |
| Initial planning with ChatGPT | 2026-12-24 | — | Not measured | Not measured | Starter package and proposed architecture, before this repo's first commit |
| Architecture review (Claude Code) | 2026-12-24 | ~23:45–23:52 JST | Not measured (reading/approval) | ~7 min | Review only; no implementation |
| Phase 0 contract freeze + scaffold (Claude Code) | 2026-12-25 | ~00:00–00:35 JST | Not measured (approval message + this review) | ~35 min | Includes dependency install, two fix cycles and scaffold verification |
| **Running total** | | | **not yet measured** | **≈ 42 min** | |

Candidate focused time is not yet measured for any session. Only measured values will
appear in the README; unmeasured sessions will be stated as unmeasured rather than
estimated.
