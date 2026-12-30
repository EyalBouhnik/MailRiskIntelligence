# AI-assisted development process

This is a living record of actual work, not a retrospective fiction. Enter new events when they occur. Do not imply an agent ran, a test passed, or a candidate made a correction unless that happened.

## Candidate intent and initial planning (2026-12-24)
- Candidate shared the xEngineer role description, task brief and mock mailbox data with ChatGPT.
- Candidate confirmed the full-stack/pipeline-focused evaluation track.
- ChatGPT summarized the assignment and proposed a modular monolith, chained extraction and risk agents, React/TypeScript, Express/TypeScript, SQLite, Groq, validation, bounded failures, testing and a potential graph.
- Candidate asked what Groq was; ChatGPT explained that it is distinct from Grok and proposed using it as the model-serving provider.
- Candidate requested moving forward; ChatGPT prepared this starter package and proposed architecture/plan. No product implementation, autonomous coding-agent execution, live LLM call or verification test has occurred yet.
- Technology choices are proposals until explicitly approved by the candidate. Time spent on this planning session has not been measured.

## Agent activity log (append as work occurs)
| Timestamp | Tool / agent | Prompt or artifact reference | Result / changes | Candidate review or correction | Evidence |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

For each substantial handoff capture the actual prompt or exported agent plan, assigned scope, decisions/changes, how output was checked, and any corrective follow-up. Store long logs in docs/process/ if useful; redact keys and sensitive data.

## Decision log
| Decision | Alternatives | Reason / tradeoff | Approved by / when |
| --- | --- | --- | --- |
| Modular monolith (proposed) | Microservices, agent framework | Reduce coordination and deployment complexity within timebox | Pending |
| TypeScript front/back (proposed) | Python/FastAPI backend | Shared contracts and one language | Pending |
| Configurable Groq provider (proposed) | Local or alternative free provider | Brief-supported free-tier option; verify account/model constraints | Pending |
| Explicit unassessed fallback (proposed) | Default low/none score, fabricated mock results | Avoid false risk conclusions when AI is unavailable | Pending |

## Test evidence
Record commands, actual outputs or concise result, commit, and known failures.

## Actual time spent
**Session 2 started on 2026-12-30 at approximately 09:16 (Asia/Jerusalem).** I resumed work at the contract review step.

| Session | Local time | Candidate time | Notes |
| --- | --- | --- | --- |
| Initial planning and review | Dec 24 ~23:19 to Dec 25 ~00:09 | Pending confirmation | First task upload to pause gives an observed window of about 50 minutes. I did not start a stopwatch. Exclude any unattended intervals before counting focused minutes. |
| Break | Dec 25 ~00:09 to Dec 30 ~09:16 | 0 min | Excluded the full break, including unattended Claude Code activity. |
| Contract review and follow-up | Dec 30 ~09:16 onward | In progress | At resume, GitHub main still pointed to 95a1c44. I subsequently pushed Phase 0 for review as 98137ec. |

I count overlapping focused intervals once and track unattended agent runtime separately. The first session's elapsed window is an estimate. I will verify focused time before reporting the total.

The [implementation handoff](docs/IMPLEMENTATION_HANDOFF.md) was prepared by ChatGPT during the pause. ChatGPT revised the assignments after reviewing the scaffold. I used these instructions to start three development sessions.

## Architecture review and handoff (2026-12-24 to 2026-12-25)

### Why I chose multiple coding agents

I could have completed the assignment with one or two models. I chose to use several so I could show how I coordinate independent contributions, review one model's proposal with another, and take responsibility for the integrated result. The brief leaves the number of coding models to me. The two agents required inside the application have separate jobs: extracting facts and assessing risk.

Each handoff costs time. I decided to agree on shared TypeScript contracts before parallel implementation, assign each module a single owner, and use separate Git worktrees for concurrent changes. I will judge the approach by whether the components work together and how much rework the handoffs require.

### What happened so far

| Step | Status | Evidence or next check |
| --- | --- | --- |
| 1. Requirements | Complete | I confirmed the full-stack/pipeline track and reviewed the brief and ten sample emails with ChatGPT. |
| 2. Repository | Complete | I created an isolated repository and pushed the initial planning commit `95a1c44` to the private GitHub repository. |
| 3. Initial design | Complete | ChatGPT drafted the architecture and work plan. I asked for a separate review before coding. |
| 4. Architecture review | Complete | Claude Code returned an architecture review. I shared it with ChatGPT for a second review and sent the revised instructions to Claude. |
| 5. Contract freeze | Reviewed | Phase 0 (98137ec) includes shared DTOs, ports, SQL and UI stubs. Claude reported a successful build and nine tests. ChatGPT separately exercised the SQL schema in memory. |
| 6. Assign implementation tasks | Complete | I created three worktrees from the same commit and sent each agent its own prompt. |
| 7. Parallel development | In progress | Awaiting individual commits, test evidence and blockers before integration. |
| 8. Integration and tests | Planned | Check a complete email flow and a failure of Agent B after a successful extraction. |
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

I also asked Claude to correct the schedule. The proposed phase estimates add up to 420 minutes if run sequentially. That estimate is separate from my actual focused time, which remains to be recorded.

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
