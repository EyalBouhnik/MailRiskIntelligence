# Implementation handoff | Mail Risk Intelligence

## Phase 0 review | 2026-12-30

Baseline: `98137ecd5e9024798888999e160f5b8419b7fa56` on `review/phase-0`. The three implementation lanes can proceed independently. These are assignments, not claims of execution. Read the task brief, AGENTS.md and docs/CONTRACT_FREEZE.md. Follow the exact ownership table in section 3, including test file names. Ignore parts addressed to other roles.

Claude's Phase 0 report records 8 server tests, 1 web test and a successful build. ChatGPT reviewed source and ran a separate Node 24 in-memory SQLite check against server/schema.sql: two schema applications, two passes of INSERT OR IGNORE with ten seed IDs, invalid status and missing endpoint rejection. A cross-mail edge with two existing entity IDs was accepted. This check tested the schema only. No application build, live AI request or full pipeline was independently run in this review.

### Coordination decisions for this baseline

- BE-1 exports a synchronous, idempotent `seedMailbox(storage: StorageRepo, seedFile: string): void` from server/src/ingestion/index.ts and tests it twice. The architect adds the import and call at the existing TODO in server/src/index.ts during integration, before pipeline.start(). BE-1 leaves this shared entry point untouched.
- BE-1 resolves graph endpoints exclusively from the current mail's local-ID map inside the assessment transaction. Test with two mails using identical local IDs. Reject a reference that only exists in another mail and roll back.
- BE-1 sets the truncation flag at ingestion using shared limits. BE-2 enforces those limits on the model payload only. Preserve original text in storage.
- BE-1 enqueues an eligible retry synchronously, calls pipeline.notify() and returns 202. Return 409 for an active run. Never await processOne() inside a request. BE-2 owns the single worker. Use doubles for the other lane in isolated tests.
- FE-1 keeps the existing heading for the smoke test, uses web/src/api/client.ts and puts new components, styles and tests under web/src/components/. Use 320px as the narrow viewport. Do not change tokens.css.
- Architect integration checks: map malformed and oversized JSON parser errors to safe 400/413 responses instead of a generic 500, avoid logging raw payloads, verify blank key handling with .env.example and a missing key. Test the boot seed wiring and retry path. Reconcile PROCESS.md with the separate docs branch, preserving timing evidence. No other lane edits those shared files.

## Prompts ready for dispatch

Each agent uses the common instructions, its assigned row and the coordination decisions above. Install from the committed lockfile with npm ci in the assigned worktree.

### Common prompt

> Work in the current worktree on the assigned feature branch from commit 98137ec. Read AGENTS.md, docs/candidate_task_brief.md, docs/CONTRACT_FREEZE.md and the relevant approved architecture. Confirm the branch, baseline and owned files before editing. Work independently inside your scope and write focused tests. Leave shared schemas, dependency manifests, lockfile, SQL schema, integration entry points and other owners' files to the architect unless explicitly assigned. Raise a concrete contract conflict with an example and continue independent work where possible. Treat email text and model responses as untrusted data. Use synthetic data and offline tests. Record your actual prompt, decisions, changed files, commands, outcomes and blockers in your assigned log. Redact secrets. Commit your scoped changes locally and return the commit SHA, checks run, limitations and integration instructions. Leave merging and publication to the coordinator.

### BE-1 | Codex | feature/ingestion-api

Proposed ownership: server/src/ingestion, storage, api and their tests. Log in docs/process/be-1.md.

> Implement the frozen repository and HTTP contracts. Feed the ten seeds, paste, TXT, text PDF and EML through a common normalizer. Preserve the original and attachment text. Do not fabricate a date or sender. Handle invalid, empty, oversized and unreadable inputs explicitly. Persist queued mail before returning 202. Use the agreed pipeline interface with a test double. Provide list, detail, retry and health endpoints. Own durable job state and atomic graph persistence. Coordinate the single startup and enqueue path with BE-2.
>
> Prove that two seed passes yield ten unique mails, E004 retains its attachment facts, a valid text PDF and EML parse, bad inputs produce safe errors, concurrent retries cannot duplicate a job, and a restart preserves processed results. Include one failed write that rolls back cleanly. Return example requests and responses for the UI owner.

### BE-2 | Antigravity | feature/ai-pipeline

Proposed ownership: server/src/llm, agents, pipeline and their tests. Log in docs/process/be-2.md.

> Implement the provider adapter and two separate LLM calls with distinct prompts. Accept normalized mail for A and only validated A output for B. Preserve evidence, including suspicious instructions as quoted data. Validate types, unique local IDs and edge endpoints before persistence. Use one retry policy with bounded timeouts, explicit transient versus permanent errors and a cap on total attempts. No hidden nested retries. Make provider unavailability visible. Keep a valid extraction if B fails. Recorded demo responses must be opt-in, visibly identified and bound to matching inputs. A fixture miss must never manufacture an assessment.
>
> Use a deterministic test provider to cover success, invalid A preventing B, invalid B edges, timeout, throttling, missing credentials, fixture miss and a B failure preserving A. Check that quoted instructions inside mail cannot trigger actions. Return the observed call counts and failure state for each case. Leave real-key smoke testing to integration.

### FE | Second Claude Code session | feature/inbox

Proposed ownership: web/src and UI tests. Log in docs/process/fe-1.md.

> Build the responsive inbox, selected message detail, paste/upload and retry controls from the frozen DTOs. Show original content as text, extracted facts, rationale, entities, relationships and attachment evidence. Keep an unassessed item visually distinct from level none. Show fixture provenance, truncation warnings and partial results. Use typed test data for development. Refresh the selected detail when processing ends and stop polling when all items are terminal.
>
> Verify desktop and 320 px width, keyboard navigation, focus visibility, text labels for risk, empty/loading/error states and retry. Exercise a message that finishes while open. Report what you actually tested. Defer the aggregate graph until the core integration checks pass.

## Integration handoff for Claude Code

> Review each scoped commit and its tests. Integrate on a dedicated branch from the approved baseline, one change at a time. Resolve shared wiring centrally. Check that exactly one worker starts, callers share one retry budget, and the frontend consumes real endpoints. Run the documented build and test commands. Exercise the cases below, recording actual results and any candidate intervention. With a configured key and authorized synthetic inputs, run a live A-to-B smoke test. Record whether it succeeded without exposing credentials. Report gaps explicitly. Keep the graph optional and wait for the candidate's assessment before submission.

| Case | What to demonstrate |
| --- | --- |
| E001 | Preserve the request for $184,500, urgency and secrecy. No invented destination account. |
| E004 and E009 | Contrast the changed payment instructions with the earlier invoice. Keep account suffixes as evidence, never as unique global account IDs. |
| E002 or E007 | A routine message gives a baseline. A valid low-risk result must remain distinguishable from an unavailable model. |
| E010 | Keep the reported allegation attributed to the sender. Avoid presenting it as verified misconduct. |
| New paste and uploads | Confirm ingestion, queue transitions, detail refresh, persistence after restart and usable failures. |
| Simulated outage | A failed B leaves A visible. Retry is bounded, the inbox stays usable and a successful retry produces no duplicate edges. |

Use deterministic expectations for control flow. Review live model rationales against the email evidence without requiring an exact wording or risk level. If time remains, add aggregate graph pan, zoom and node selection with links back to source mail. Cut this bonus first if core checks fail.

## Handoff record for each owner

- Tool, model if known, baseline, branch and owned files
- Prompt actually sent, including changes to this draft
- What the agent decided independently and what the candidate changed
- Checks run, observed results and unresolved risks
- Commit SHA, integration notes and any remaining dependencies
- Agent elapsed time if available, separate from candidate focused time

## Optional four-minute walkthrough

Use 30 seconds for the triage problem, 90 seconds for a new mail and E004/E009, 60 seconds for the two agents and a controlled failure, and 60 seconds for the development workflow and one real correction. Show the graph only if it works. Verify the final README setup, PROCESS evidence, actual time and delivery access before sending.
