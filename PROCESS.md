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

Implementation logs include [BE-1](docs/process/be-1.md), [BE-2](docs/process/be-2.md) and [FE-1](docs/process/fe-1.md).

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
The initial checks below cover the scaffold. The final section records integration checks.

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

  At the end of Phase 0, the application still used stubs and had made no live LLM calls.

## Actual time spent

**About four hours of focused work** through the final application checks, including planning, agent coordination, implementation review, debugging and testing. This is my estimate. I did not use a stopwatch. Packaging and the optional recording followed those checks.

| Session | Approximate window (Israel local time) | Work |
| --- | --- | --- |
| Initial planning and review | Dec 24 at 23:19 to Dec 25 at 00:09 | Reviewed the brief and architecture, agreed on scope and approved scaffolding. |
| Implementation and verification | Dec 30 from 09:16 to about 12:41 | Reviewed contracts, coordinated the three implementation branches, integrated the app and verified the results. |

These windows span roughly 4 hours and 15 minutes. I excluded the multi-day break and unattended work from the estimate and counted overlapping sessions once. The Phase 0 agent log estimated 42 minutes of execution, some of it unattended. I did not add that runtime to my total.

The [implementation handoff](docs/IMPLEMENTATION_HANDOFF.md) was prepared by ChatGPT during the pause. ChatGPT revised the assignments after reviewing the scaffold. I used these instructions to start three development sessions.

## Architecture review and handoff (2026-12-24 to 2026-12-25)

### Why I chose multiple coding agents

I could have completed the assignment with one or two models. I chose to use several so I could show how I coordinate independent contributions, review one model's proposal with another, and take responsibility for the integrated result. The brief leaves the number of coding models to me. The two agents required inside the application have separate jobs: extracting facts and assessing risk.

Each handoff costs time. I decided to agree on shared TypeScript contracts before parallel implementation, assign each module a single owner, and use separate Git worktrees for concurrent changes. I will judge the approach by whether the components work together and how much rework the handoffs require.

### Workflow status

| Step | Status | Evidence or next check |
| --- | --- | --- |
| 1. Requirements | Complete | I confirmed the full-stack/pipeline track and reviewed the brief and ten sample emails with ChatGPT. |
| 2. Repository | Complete | I created an isolated repository and pushed the initial planning commit `95a1c44` to the private GitHub repository. |
| 3. Initial design | Complete | ChatGPT drafted the architecture and work plan. I asked for a separate review before coding. |
| 4. Architecture review | Complete | Claude Code returned an architecture review. I shared it with ChatGPT for a second review and sent the revised instructions to Claude. |
| 5. Contract freeze | Reviewed | Phase 0 (98137ec) includes shared DTOs, ports, SQL and UI stubs. Claude reported a successful build and nine tests. ChatGPT separately exercised the SQL schema in memory. |
| 6. Assign implementation tasks | Complete | I created three worktrees from the same commit and sent each agent its own prompt. |
| 7. Parallel development | Complete | BE-1 `c3913ce`, FE-1 `1b8829c` and BE-2 `e54ecea` integrated. |
| 8. Integration and tests | Complete | All ten sample emails received live assessments across the initial run and retries. See the [invoice investigation](#invoice-assessment-investigation-2026-12-30). |
| 9. Submission | Planned | Verify clean setup, review the evidence and report actual focused time. |

### Where I intervened

My first instruction to Claude Code included this constraint:

> Review the proposed architecture critically against the assignment requirements, evaluation criteria, and 5–6 hour time box.
>
> Identify gaps, risks, unnecessary complexity, and improvements. Propose clear module boundaries, shared contracts, and an implementation plan suitable for multiple coding agents working in parallel.
>
> Do not implement any application code yet.

After the review, I sent Claude a narrower implementation scope. These are excerpts from the follow-up prompt:

> - Fixture mode must be explicitly enabled and clearly labeled. Never fabricate analysis for new emails.
> - Prefer strict JSON parsing before controlled recovery.
> - Never merge entities using partial account numbers.
> - Preserve valid Agent A output when Agent B fails.

These choices affect what a reviewer sees. For example, if extraction succeeds and risk analysis times out, the original message and extracted facts should remain visible. The UI must distinguish an unavailable assessment from a successful assessment with risk level `none`.

I also asked Claude to correct the schedule. The proposed phase estimates add up to 420 minutes if run sequentially. My own estimate is recorded under [Actual time spent](#actual-time-spent).

### Agreed division of work

| Owner | Responsibility |
| --- | --- |
| Candidate | Approve scope, review contracts, resolve disagreements and verify the integrated product |
| ChatGPT Astra | Review design decisions and consolidate the process record from evidence |
| Claude Code, architecture session | Define shared interfaces, scaffold the project and coordinate integration |
| Codex | Implement ingestion, persistence and the HTTP API |
| Antigravity | Implement the LLM adapter, extraction, risk analysis and failure handling |
| Claude Code, separate frontend session | Implement responsive inbox and detail views, then the optional graph if time allows |

The implementation assignments describe the plan at this checkpoint. Each handoff will record what actually ran and any changes to these responsibilities.

### Scope decision (2026-12-30)

I chose to finish as soon as the required workflow, failure handling, responsive UI, tests and submission documents are ready. The suggested 5–6 hours are a planning guide. We will report actual focused time even if we finish early. I will prioritize issues that block integration or affect the accuracy of a risk assessment. The aggregate graph and optional recording can follow if they add value without delaying delivery.

### Starting the three implementation sessions (2026-12-30)

I kept the original checkout available for integration. I assigned each session a separate branch, fixed file ownership and instructed the agents to test and commit locally without pushing or merging.

| Role | Tool and model shown at dispatch | Branch | Expected handoff log |
| --- | --- | --- | --- |
| BE-1 | Codex Desktop, GPT-6.3 Astra High | `feature/ingestion-api` | `docs/process/be-1.md` |
| BE-2 | Antigravity, Gemini Helium High | `feature/ai-pipeline` | `docs/process/be-2.md` |
| FE-1 | Claude Code, Opus 5.6 | `feature/inbox` | `docs/process/fe-1.md` |

Two integration checks emerged from review. The SQLite schema accepts an edge between existing entities from different messages. BE-1 must resolve endpoints within a single mail and test rejection of foreign IDs. Also, the example environment leaves LLM_API_KEY empty while the Phase 0 validator accepts only a missing or nonempty key. The integration owner should handle blank keys as missing and verify that both configurations start safely with no risk score. No live provider result has been verified at this point.

### Live provider preflight (2026-12-30)

My first Groq chat request returned HTTP 404 (`model_not_found`). I checked the effective `LLM_MODEL` and queried the models endpoint with the same credentials. The list returned HTTP 200 and omitted `llama-3.3-70b-versatile`. It included `openai/gpt-oss-20b` and `openai/gpt-oss-120b`. This isolated the issue to model availability for this configuration. A successful model-list request does not verify generation.

I set LLM_MODEL to `openai/gpt-oss-20b` locally and repeated the direct Node fetch request to Groq's chat completions endpoint. The response was HTTP 200 with the requested text, `STARGO CONNECTION SUCCESSFUL`. This verifies a live text completion with the integration credentials. The request bypassed our application. Structured responses, the agent chain, storage and the UI remain to be tested together.

### Pre-integration code review (2026-12-30)

I pushed the backend and inbox branches separately for ChatGPT to review against the shared contracts while the pipeline was still in development. The review covered BE-1 at `c3913ce` and FE-1 at `1b8829c`. The agents reported 27 server tests and 35 web tests passing in separate checkouts. The frontend browser check used a stub API. ChatGPT inspected code and test sources without rerunning those suites.

- The backend resolves graph endpoints within a single message. It includes a regression test for reused IDs. The frontend distinguishes an unavailable assessment from a completed assessment of level none.
- At integration, call seedMailbox after recovery and before the worker starts. Check that restarting still yields exactly ten seed messages.
- Map malformed or oversized JSON in the application middleware to 400/413 without logging request bodies. The router tests alone cannot verify errors raised before the router.
- Review manual retries. The API accepts a completed run even though the UI offers retry only after failure or no assessment. Requeuing currently clears the previous result and graph before replacement. Decide whether to reject completed retries or preserve the last successful result.
- Both agent logs mention the same npm audit summary, including two critical advisories. Check runtime dependency exposure separately. No dependency changes or fixes are claimed here.

### Inbox and API integration (2026-12-30)

After the review, I asked ChatGPT to proceed with integration. It combined the Groq configuration, BE-1 and FE-1 on `integration/inbox-api` while BE-2 was pending. Commit `2974135` seeds the mailbox after recovery, maps invalid and oversized JSON to safe errors, and rejects attempts to retry an already completed assessment with HTTP 409. This protects the stored result and graph from being cleared by a retry. The UI offers retries for failed or unassessed messages.

- The build and type checking passed. The combined test run passed 28 server tests and 35 web tests. The React smoke test emitted act warnings.
- ChatGPT started the server twice with the same temporary SQLite database and no API key. Both starts returned ten seed messages. Chromium loaded the UI through Vite against the real API, displayed the E004 attachment and text, and showed no horizontal page overflow at 1366 and 320 pixels. Pasting a message opened its details and brought the API count to eleven.
- The AI worker was still a stub in this build. The check did not exercise extraction, risk assessment or graph generation. A runtime-only npm audit reported five high-severity package entries and zero critical entries. Dependency remediation remains open.

### Human-in-the-loop approval for the AI pipeline (2026-12-30)

I checked each agent’s Git worktree using `git status -sb` and `git log -1 --oneline`. Across two checks, `feature/ai-pipeline` still pointed to `98137ec` and listed the same five modified or untracked files. ChatGPT flagged the unchanged status and suggested checking Antigravity. I opened the session, confirmed that Gemini was waiting for my approval, approved the pending action and saw work resume. The Git checks helped me spot a possible delay. The agent session showed me what needed attention.

### Pipeline review and integration (2026-12-30)

After I confirmed that Antigravity committed locally, I pushed BE-2 at `e54ecea`. ChatGPT compared the twelve files with the frozen interfaces and combined the branch with the inbox and API (`ce3f2fe`). The first combined run passed 105 tests. Repeating the provider test with a placeholder API key in a local .env exposed a failure. Deleting the environment variable allowed dotenv to reload the key. The test now sets the value to an empty string.

The review prompted two runtime changes in `4f40e6d`. The local Ollama adapter omits Groq credentials even if the environment still contains a key. If saving the extraction throws, the pipeline records a persistence failure and stops before Agent B, provided the failure can still be written. ChatGPT added regression tests and an API integration test backed by an on-disk SQLite database. It also isolated the React shell test from network calls.

- `npm run build` passed, including type checking. `npm test` passed 73 server and 35 web tests with a placeholder key in a temporary .env.
- ChatGPT ran the application against a temporary local HTTP server that supplied controlled model responses. Ten emails produced twenty calls in A/B order. Restarting preserved the results and relationships with no additional calls. Paste, TXT, EML and a text PDF all reached the pipeline.
- Invalid extraction stopped before B. A dangling relationship from B failed after one retry, preserved the extraction and stored no graph rows. In Chromium, keyboard selection, message detail, visible risk text and paste worked. The checked layouts had no horizontal overflow at 320 and 1366 pixels. A separate run started without a key.
- These checks exercise integration and error handling. The quality of model output on the supplied emails still needs a live run. No simulated responses were saved as reviewer fixtures.

### Live Groq run and throttling (2026-12-30)

**What I observed.** I ran the ten supplied emails locally with Groq and `openai/gpt-oss-20b`. Two messages received verdicts (one high, one low). Eight had no verdict and the queue was empty. I opened a failed message and shared the extraction error with ChatGPT. That first screenshot identified rate limiting on one message. The recovery command later confirmed the same error code on all eight.

**What we wanted to protect.** A temporary limit on one call could cause the remaining queue to fail in quick succession. The goal was to let the provider recover, keep the inbox usable and preserve completed assessments. An unanswered request must leave risk unknown.

**How we traced it.** I asked who controlled the call timing. Claude Code scaffolded the interfaces and Gemini implemented the TypeScript orchestrator in BE-2. ChatGPT reviewed the HTTP adapter and `MailPipeline` together. One worker prevented simultaneous calls, but a fast response allowed the next call to start immediately. A successful ten-message run needs twenty calls before retries. The old retry delay was capped at five seconds and the next message inherited no wait. We did not establish which account quota triggered the 429 responses.

**What changed.** ChatGPT implemented and tested [the scheduling and recovery fix](https://github.com/EyalBouhnik/MailRiskIntelligence/commit/f1c2e3fd22cdcf05ac80efae7cca3f42670612b7) on `fix/groq-pacing`. The orchestrator spaces Groq calls and applies one [shared cooldown](ARCHITECTURE.md#single-worker-rate-control) to extraction, assessment and subsequent messages. This trades some throughput for fewer repeated failures. The per-stage retry budget remains one. A [separate recovery command](README.md#recover-from-a-groq-rate-limit) lets me retry only the affected sample emails.

| Check | Evidence |
| --- | --- |
| Automated | ChatGPT ran the build and 111 tests passed (76 server, 35 web). The tests include a 429 on the last permitted attempt and a long provider cooldown. |
| Local simulation | A controlled HTTP server reproduced two completed messages and eight throttled ones. The command requeued eight, then zero when repeated immediately. After the simulated limit was lifted, sixteen calls processed the eight messages with shortened test intervals. Both original results were unchanged. |
| Live recovery | I ran `npm run retry:limited`. It reported eight requeued Groq seed failures with code `llm_rate_limited`. The output showed failures during both extraction (e.g. E003) and assessment (e.g. E004). E001 and E002 remained completed. I restarted the application with the same model and SQLite database. |

**Live progress.** The inbox went from two to seven assessed messages (four high, one medium, one low and one with no risk found). At the next check two messages had no assessment and one was still processing. E004 showed a different failure on its second run. Agent A's extraction was visible, but the assessment returned `llm_invalid_request`. The application maps multiple provider responses to this code, so the original HTTP status and specific cause could not be inferred from the UI. This is a separate investigation from rate limiting. The later invoice investigation records the next check.

### Inbox filters and mobile review (2026-12-30)

I asked ChatGPT to make the six overview cards clickable and adapt the interaction for phones. This lets reviewers isolate high-risk messages or find emails that still need an assessment. Each button filters the current list locally. The totals still describe the whole mailbox. A check mark and a pressed state identify the selection. Returning from a message on mobile keeps the filter.

ChatGPT added three UI tests for switching and clearing filters, empty results, focus and live queue changes. The build and all 114 tests passed (76 server, 38 web). Chromium checks covered touch and keyboard input, the detail view, returning to the list and opening the add form at 320, 390, 540, 768, 1024 and 1366 pixels. The initial 768-pixel layout split a label mid-word. Switching to three columns there kept the label intact.

In the same check, a local simulated provider received 20 calls for ten messages. Restarting the server with the same SQLite file and exercising the filters added zero calls. The test verified persistence and UI behavior independently of live Groq availability.

### Invoice assessment investigation (2026-12-30)

I paused UI work after the filter showed two remaining failures. Eight messages had a verdict (five high, one medium, one low, one with no risk found). I asked whether the supplied data contained a deliberate edge case. Both failures involved the same vendor. The newer invoice references the older one and asks for a larger payment to a different account. ChatGPT compared the supplied data with the repository copy and checked that the ten messages and four attachment texts reached the extraction prompt intact. The data provides a useful test of payment changes. There was no evidence of a hidden instruction causing the failure.

I queried the local API. E004 and E009 both had a saved extraction and an assessment error classified as `llm_invalid_request`. I then ran a diagnostic that submitted only those saved extractions to Agent B, 15 seconds apart, without changing the database. Both calls returned HTTP 400 with `json_validate_failed`. Neither returned a failed generation to inspect. This reproduces a JSON validation failure, but does not establish which field caused it.

**Why the original error was misleading.** The HTTP adapter grouped the provider's JSON validation failure with permanent request errors. That classification stopped the orchestrator before it could retry the failed stage. This happened separately from the earlier HTTP 429 rate limit.

**One hypothesis.** Both invoices contain the routing identifier `044000037`. JSON permits `"044000037"` as a string. An unquoted number with those leading zeros would fail parsing. I asked ChatGPT to record the distinction because the provider returned no rejected text to check. The identifier remains a possible trigger, not a confirmed cause.

**First change.** ChatGPT clarified the formatting of identifiers and bank details in the [assessment prompt](server/src/agents/prompts.ts). The orchestrator now treats this specific Groq response as invalid output. Its single retry omits the provider format hint for that request. Local JSON parsing, schema validation and graph checks still apply. Ordinary request errors remain terminal. No invoice-specific logic or preselected risk verdict was added.

**Controlled verification.** The build and 120 tests passed (82 server, 38 web). A separate local HTTP simulation returned the same rejection for both invoice assessments, then valid test responses on retry. SQLite stored ten completed runs after ten extractions and twelve assessments. Tests also covered a second rejection, malformed JSON and invalid graph edges.

**Live recheck.** I selected **Retry analysis** for the two invoices. The inbox showed E004 assessing while E009 waited in the queue. E004 then failed on its third run with `invalid_model_output`. The local parser could not read the risk response as JSON. Agent A’s extraction remained visible and the app withheld the risk verdict. E009 subsequently completed with a low-risk assessment. With the queue empty, nine of ten messages had verdicts (five high, one medium, two low and one with no risk found). E004 remained unassessed. The attempt counter records whole runs, so it does not tell us how many provider calls each stage made.

**Follow-up after E004 failed again.** I shared the two live results and asked ChatGPT to check the remaining failure and document the change. The first fix improved error handling but still allowed malformed text to reach the parser. For Agent B with Groq and `openai/gpt-oss-20b`, ChatGPT changed the initial request from JSON object mode to [strict structured output](ARCHITECTURE.md#json-generation-and-validation). The model receives a schema during generation. The application still validates the graph and withholds any invalid verdict. Neither invoice was edited.

**Verification of the follow-up.** The build and 125 tests passed (87 server, 38 web). Five format tests checked the provider, model, stage and JSON mode settings. A separate local HTTP simulation validated the outgoing schema, deliberately returned malformed data for E004 and left nine completed runs. After a manual API retry with a valid simulated response, E004 completed and the other nine stored results were unchanged. The next live check is recorded below.

### Compact retry and explicit re-analysis (2026-12-30)

I shared a screenshot showing E004 still failed on its fourth run. A read-only diagnostic using the stored extraction confirmed Groq rejected the strict schema request with HTTP 400 and `json_validate_failed`. A second diagnostic kept the schema, requested low reasoning effort and asked for a shorter response. It returned HTTP 200 and passed local validation with six entities, three relationships and a low risk level. The diagnostic did not write to SQLite. The changed payment destination warrants human review regardless of the model's verdict. The effect of each request change in isolation is unknown.

ChatGPT applied that compact request to the existing retry for strict assessments. The initial request remains unchanged.

I requested a **Re-analyze** action for completed messages. ChatGPT added confirmation, a dedicated endpoint and a temporary SQLite snapshot to preserve the previous assessment through failure or restart. Failed messages continue to use **Retry analysis**. The feature processes only the selected message.

The build and 130 tests passed (90 server, 40 web). Chromium checks with simulated provider responses exercised cancellation, a failed replacement at 320 pixels and a successful replacement at 1366 pixels. The failed run kept the prior extraction and graph. The successful run used the compact retry and replaced the verdict. Separate tests covered duplicate requests and reopening SQLite during re-analysis.

**Live verification.** After the update, I retried E004 in the app. Groq returned a medium-risk assessment for invoice NS-4471. The rationale flagged the change in bank details for a $47,300 payment and recommended independent verification. The earlier invoice NS-4188 had a low-risk assessment. Each result came from the individual email and its attachment text. The app did not compare messages automatically.

All ten supplied messages now had verdicts across the initial run and retries (five high, two medium, two low and one with no risk found). A separate uploaded message was still being re-analyzed and was excluded from those counts. The UI confirmed that the previous result remained visible while queued. The final screen confirms the E004 verdict but does not identify which internal attempt produced it.


### Submission review

I asked ChatGPT to check the deliverables and prepare a source archive. It compared the tracked files with the integrated GitHub branch and checked the contents for credentials and personal messages. I reviewed the working sessions and estimated my focused time at about four hours. The sample mailbox contains only the ten supplied fictional messages.

I exported only the ten completed seed runs. ChatGPT converted the validated extraction and assessment objects into the existing fixture format, keyed by the current prompts and inputs. These are the saved results from the live runs, not raw provider transcripts. A replay check compared all twenty outputs with the export. The review setup uses a separate database and requires explicit fixture mode. New mail without a matching recording stays unassessed.

### Product walkthrough

[Watch the demo on Google Drive](https://drive.google.com/file/d/18StRw5vqG5dAPxEfOJDm-ML7F8gdqF5K/view?usp=sharing) · [Jump to the chapter list](README.md#product-walkthrough)

I asked ChatGPT to show the product in use, including the controls, risk findings, message details and mobile flow. The recording uses the built application and a separate in-memory SQLite database. It replays the saved Groq responses and controls the timing of each stage so viewers can read the progress indicators. No new model requests were made for the recording.

The recording starts with nine sample messages. The original E001 message is uploaded as an EML file for the tenth. The recording setup checks that the parsed content matches the sample and that the timestamps refer to the same instant before mapping the normalized EML date to the same recorded extraction. This extra mapping is confined to the recording. The distribution uses the ten original seed inputs. Captions, pointer highlights, camera movement and chapter markers were added for clarity.

I reviewed the 3 minute 29 second walkthrough and shared it on Google Drive. The README links to the video and provides chapter times. The source checkout includes the replay data and does not require a video download.
