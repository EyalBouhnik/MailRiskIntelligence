# Mail Risk Intelligence — Architecture (v0.2, approved)

**Status:** approved by the candidate on 2026-12-25 and frozen at the end of Phase 0.
The task brief remains authoritative. Implementation-level detail lives in
[docs/CONTRACT_FREEZE.md](docs/CONTRACT_FREEZE.md); the review that produced this
version is [docs/ARCHITECTURE_REVIEW.md](docs/ARCHITECTURE_REVIEW.md).

## Goals and scope

Full-stack / pipeline track MVP within the time box. Seed the 10 supplied emails on
first run; accept pasted raw email and `.txt` / `.pdf` / `.eml` upload through the
same pipeline; run an extraction agent followed by a risk & graph agent; persist the
original and the processed result; serve a responsive inbox, detail view and
entity/relationship panel, plus an aggregated interactive graph if the core passes
first.

**Non-goals:** authentication, queues, deployment, automated financial or compliance
decisions, OCR, RAG, tool-using agents, real email actions, and — stated explicitly —
**cross-email reasoning**. No retrieval and no cross-email agent: the supplied fixture
is self-contained, and cross-mail patterns surface through graph aggregation instead.

## Stack

React + Vite + TypeScript; Express 5 + Node + TypeScript run directly by `tsx` (no
server build step); Zod for every boundary; `node:sqlite`; Vitest; plain CSS with
custom properties; Cytoscape.js for the graph.

Verified on Node 24.19.0 / npm 11.17.0; `engines` requires Node ≥ 22.5.

Three decisions worth the README:

- **`node:sqlite` over `better-sqlite3`.** Built into Node ≥ 22.5, so there is no
  native build and a reviewer's `npm install` cannot fail that way. Cost is a Node
  version floor, which is cheaper than a compiler toolchain.
- **One OpenAI-compatible provider adapter.** Groq and Ollama both speak the same
  wire format, so base URL + model + optional key covers two of the three free
  options the brief suggests. Gemini is outside the scope of this implementation.
- **Plain CSS with tokens, no framework.** The whole design system is one file of
  custom properties; both frontend agents inherit the same spacing, type and colour
  decisions with no build-time dependency.

## Choosing the model through configuration

The brief requires a free-tier or local LLM for both agents, a documented choice,
an example environment and a fallback for provider failures. We chose to expose
`LLM_MODEL` so a reviewer can select a compatible model available to their account
without changing extraction, risk analysis or orchestration code.

In the 2026-12-30 preflight, Groq rejected the original Llama model ID with
`model_not_found`. We queried the model list with the same credentials, changed
only `LLM_MODEL` to `openai/gpt-oss-20b`, and received the expected text from a
direct chat request. This is the new default. For local Ollama, specify an installed
model. Keep real credentials in the local environment.

Changing models can affect JSON fidelity, latency and rate limits. After a switch,
verify both agents with the shared schemas and inspect evidence from a sample mail.
The text preflight alone does not establish pipeline correctness. A missing or
blank Groq key should put the application in unassessed mode. Never select another
provider silently.

## Modules

A modular monolith. No agent framework — two distinct specialist LLM calls chained
through a validated typed contract is the whole orchestration story, and a framework
would add dependency weight without adding judgment.

| Module | Responsibility |
| --- | --- |
| `shared/` (`@mri/contracts`) | Transport DTOs, Zod schemas, limits, statuses. Source-only, no build |
| `server/src/ports/` | The three cross-module interfaces: storage, LLM provider, pipeline |
| `server/src/ingestion/` | Seed JSON / paste / file → canonical mail |
| `server/src/storage/` | `StorageRepo` over SQLite |
| `server/src/api/` | REST handlers. No model-specific logic |
| `server/src/llm/` | Provider transport + JSON salvage. No prompts |
| `server/src/agents/` | Prompts, validation, the two agents |
| `server/src/pipeline/` | Orchestration, timeouts, bounded retry, state transitions |
| `web/src/` | Inbox, detail, ingestion form, status/error states, graph |

`server/src/index.ts` is the composition root and knows nothing about how any
adapter works.

## End-to-end flow

1. Validate type and size; parse safely into a canonical mail. Absent metadata stays
   `null` — nothing is invented. Never execute attachment content, never fetch a link.
2. Persist the mail with a `queued` run and return `202` with the id immediately. The
   HTTP request never waits for processing.
3. A single-process worker (concurrency 1) drains the queue.
4. Agent A receives the delimited untrusted content and returns structured fields,
   validated with Zod. **The extraction is persisted before Agent B runs.**
5. Agent B receives only a valid extraction and returns risk level, rationale, tags,
   entities and relationships. Validation rejects dangling graph edges, duplicate
   entity ids and self-loops — the whole assessment, not a pruned version of it.
6. Result and graph rows are written in one transaction; status becomes `completed`.
7. The client polls the list while anything is non-terminal. Raw content stays
   readable in every state. Retry is explicit. Runs interrupted by a crash return to
   `queued` at boot.

## Reliability and honesty

- **`unassessed` is a distinct terminal state**, not a kind of failure and not a risk
  level. A mail with no AI result never renders as risk "none"; `riskLevel` stays null.
- **Strict JSON first, then one bounded recovery.** `JSON.parse` on the raw response;
  only on failure, strip a fence and find the first balanced object. If that fails the
  response is invalid — no field repair, no guessing. Salvage is recorded.
- **At most one retry**, only for transient errors or a single invalid response. Never
  for auth, retired model, invalid request or a fixture miss.
- **Provenance on every stored result:** mode (`llm` / `fixture` / `unavailable`),
  provider, model, prompt version, contract version.
- **Fallback with no key:** the inbox, ingestion, storage, detail view and error states
  all work; every mail is stored `unassessed` with a retry option. No fabricated result,
  and no deterministic default dressed up as an assessment.
- **Fixture mode is opt-in and labelled.** `LLM_PROVIDER=fixture` replays responses
  recorded from real runs, badged in the UI, and **a mail with no recording becomes
  `unassessed` rather than receiving an invented assessment.**
- **Untrusted input throughout.** Mail content goes only in the user message inside
  explicit delimiters; the system message never carries mail content. Agents extract
  and assess, never obey. No tools, no network, no link fetching. Hosted LLM mode
  transfers mail text to the provider — documented, and intended for the synthetic
  fixture or authorised content only.

### JSON generation and validation

Agent A requests a JSON object. For Agent B on Groq with `openai/gpt-oss-20b`, the server sends a [strict JSON Schema](server/src/llm/assessmentFormat.ts) with the first assessment request. This [Groq feature](https://console.groq.com/docs/structured-outputs) constrains generation to the expected structure. The schema requires the risk level, rationale, tags, entities and relationships, rejects extra fields and allows explicit nulls for missing evidence or normalized values. The risk and entity enums come from the shared contracts.

Other models and Ollama retain JSON object mode. This keeps the stricter request specific to the configured Groq model. The tradeoff is a larger request and a second representation of the output shape. TypeScript checks the field names against the shared types. Zod remains the final check for every provider, including lengths, tag syntax and graph integrity.

The [HTTP adapter](server/src/llm/openaiCompat.ts) distinguishes a failure to generate JSON from a permanent request error. The [orchestrator](server/src/pipeline/index.ts) owns a single retry budget per stage. A change of format uses that same budget.

| Signal | Decision |
| --- | --- |
| Groq HTTP 400 with `json_validate_failed` | Treat as failed generation. Use the remaining stage retry. For the strict Groq assessment, keep the schema and request a concise response. Other JSON modes omit the format hint for that call. |
| Other invalid requests | Stop. Keep the HTTP status and a fixed description for recognized reasons. Discard the raw provider response. |
| HTTP 429 | Apply the [shared cooldown](#single-worker-rate-control) before further calls. |
| Unreadable JSON or invalid assessment | Run the local checks on every response. If the stage exhausts its retry, store `invalid_model_output` and withhold the verdict. |

A valid JSON object can still contain invented references. [Agent B](server/src/agents/index.ts) validates the result with [Zod](shared/src/risk.ts), including unique entity IDs, distinct edge endpoints and references to existing entities. If B fails, the stored extraction stays available for manual review. See the [live incident](PROCESS.md#invoice-assessment-investigation-2026-12-30).

## Storage and graph

SQLite stores messages, runs, entities and relationships. A fifth table, `reanalysis_snapshots`, holds one temporary copy of the previous result per active replacement. Startup adds the table to existing databases.

### Re-analysis of completed messages

A separate POST requires a completed assessment and a configured provider. SQLite saves the old result and queues the new run in one write transaction. Active work returns HTTP 409 on a second submission. The list counts the message once under **In progress**. The detail API includes an optional `previousRun` while the replacement is active.

The worker reuses the normal queue and restart recovery. Old graph rows remain intact until a successful replacement transaction swaps the graph and removes the snapshot. On failure the same transaction restores the old verdict, extraction, timestamps and provenance, retains the cumulative attempt count and records the most recent error. The detail view explains why the old result is still displayed.

For strict Groq assessments, a generation or validation failure with a retry left keeps the schema and the same input. The retry requests low reasoning effort, a short rationale and up to eight key entities and eight relationships. This may omit secondary connections. The local validators and one-retry budget still apply.

### Graph integrity

Validated agent payloads are stored verbatim as JSON *and* normalised into entity and
relationship tables: the JSON is the record, the tables are the query index the graph
needs. Relationships reference entity row ids, never agent-supplied local ids, so a
persisted edge cannot dangle.

Cross-mail aggregation is deliberately conservative. `canonical_key` is derived only
from exact normalised identifiers; `NULL` means "never merge". **Partial or masked
account numbers are never a merge key** — a missed merge shows two nodes, while a
wrong merge invents a false connection between real people, accounts or companies,
which is the worse failure for a risk tool. Full rules in the contract freeze, §8.

## API

`GET /api/health`, `GET /api/mails`, `GET /api/mails/:id`, `POST /api/mails`
(JSON paste or multipart upload, `202`), `POST /api/mails/:id/retry` for failed or unassessed mail and `POST /api/mails/:id/reanalyze` for completed mail. Both POST actions return HTTP 202 on acceptance. The optional aggregate graph endpoint is disabled.

One error envelope everywhere: `{ error: { code, message, retryable, details? } }`,
with user-safe messages that never leak provider payloads, keys or stack traces. No
auth, per the brief; README documents local-only use.

## Acceptance checks

See [docs/CONTRACT_FREEZE.md §11](docs/CONTRACT_FREEZE.md). Ten core checks gate the
graph bonus; the README will state what was actually tested, including whether a live
provider call was ever made.

## Single-worker rate control

A single worker limits concurrency to one, yet can still send twenty calls in quick succession for ten emails. The [first live run](PROCESS.md#live-groq-run-and-throttling-2026-12-30) showed throttling at both stages. The worker therefore schedules calls across the whole queue. Increasing only the retry count would send more requests while the provider is limiting traffic.

- **Where timing lives.** The [server entry point](server/src/index.ts) passes the interval to [`MailPipeline`](server/src/pipeline/index.ts). Its `runWithRetry()` checks one earliest start time before calling either agent. Groq defaults to 15 seconds between request starts, configurable with `GROQ_MIN_INTERVAL_MS`. This is a tuning choice. Actual account limits and token use can vary.
- **How 429 changes the schedule.** Agent A requests a JSON object. For Agent B on Groq with `openai/gpt-oss-20b`, the server sends a [strict JSON Schema](server/src/llm/assessmentFormat.ts) with the first assessment request. This [Groq feature](https://console.groq.com/docs/structured-outputs) constrains generation to the expected structure. The schema requires the risk level, rationale, tags, entities and relationships, rejects extra fields and allows explicit nulls for missing evidence or normalized values. The risk and entity enums come from the shared contracts.

Other models and Ollama retain JSON object mode. This keeps the stricter request specific to the configured Groq model. The tradeoff is a larger request and a second representation of the output shape. TypeScript checks the field names against the shared types. Zod remains the final check for every provider, including lengths, tag syntax and graph integrity.

The [HTTP adapter](server/src/llm/openaiCompat.ts) translates a positive `Retry-After` into a deadline with a one-second margin. It uses 60 seconds if the hint is missing, invalid or zero. The worker keeps the later of the pacing deadline and the provider deadline, even after the final allowed attempt. The five-second cap on ordinary transient retry delays does not shorten this shared cooldown.
- **How waiting ends.** The 30-second request timeout starts after the wait. Shutdown cancels the wait. If more than two minutes remain, the worker records `llm_rate_limited` with a UTC retry time without sending another request. The inbox remains available. The deadline lives in memory, so multiple workers would need shared rate control.

**Example from the [pipeline tests](server/test/pipeline.test.ts).** At second 0, Groq returns 429 with a 42-second delay. The worker retries at second 43. A second 429 arrives without a usable hint, exhausting the extraction retry. The next email waits until second 103 to start extraction. Assessment starts at second 118. The test uses a simulated clock.
