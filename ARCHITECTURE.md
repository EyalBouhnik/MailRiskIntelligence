# Mail Risk Intelligence — Architecture (proposed v0.1)

Status: initial design, pending candidate approval and implementation. The candidate task brief is authoritative.

## Goals and scope
Build the full-stack/pipeline track MVP within 5–6 focused hours. Import the 10 seed emails on first run; allow pasted raw email and TXT/PDF/EML upload; run an extraction agent followed by a risk & graph agent; persist original and processed information; display responsive inbox/detail views and, if time permits, an interactive aggregated entity graph.

Non-goals: authentication, distributed queues, production deployment, automatic financial or compliance decisions, OCR/image-only PDF support, RAG, arbitrary tools or real-world email actions. Flag unsupported formats or content honestly.

## Stack
React + Vite + TypeScript; Express + Node.js + TypeScript; Zod validation; SQLite; Vitest. Plain CSS or CSS modules for predictable responsive styling; Cytoscape.js for the graph if the core features pass. Use runtime-compatible dependencies and a lockfile. Groq is the preferred LLM provider because the brief identifies it as a free-tier option; validate account limits and supported model/structured-output mode before live testing. The model ID must be configurable, not a hardcoded service assumption. The app must run without a paid API key.

## Modules and ownership
- shared/contracts: transport DTOs, Zod schemas, risk levels and processing states
- server/ingestion: parse JSON seed / paste / file into a canonical mail item
- server/agents: extraction agent, risk agent, prompt templates, provider interface
- server/pipeline: orchestration, timeouts, bounded retry, state transitions
- server/storage: repository interface and SQLite implementation
- server/api: REST handlers; no model-specific logic
- client: inbox, detail, upload/paste form, graph, status/error states

Keep this a modular monolith. Do not introduce framework-heavy agent tooling merely to demonstrate agentic behavior. Two distinct specialist LLM calls are chained through a validated typed contract.

## End-to-end flow
1. Validate upload type/size; parse text safely into a canonical item with attachment text and optional metadata. Never execute attachment content or fetch links.
2. Persist raw item and set status to queued. Return the ID promptly. A single-process bounded worker executes the pipeline; cap concurrent processing (default 1) to limit API bursts.
3. Agent A receives untrusted canonical content, extracts structured fields, validates with Zod; persist extraction separately.
4. Only after a valid extraction, Agent B receives that extraction, including evidence-bearing facts that preserve suspicious wording, and returns risk assessment, entities and relationships.
5. Validate B schema and relation endpoints, store result and graph atomically, mark completed.
6. Client polls status while pending; raw content remains usable in all states. Retry is explicit after a failure. Restore interrupted queued/processing jobs on startup or mark retryable; avoid duplicate seed imports and duplicate job execution.

## Contract sketches (to implement once in shared/contracts)
Canonical mail: id (persisted), sender?, recipients[], sentAt?, subject?, body, attachments[{filename, contentType?, text?}], source, receivedAt. Preserve unknown fields as null or empty lists; never fabricate metadata. Use seed IDs for idempotency.

Extraction: sender?, recipients[], sentAt?, subject?, summary, facts[{kind, value, evidence}], attachmentFacts[{filename, summary?, facts[]}]. Include stated requests, suspicious wording, claims and source excerpts; distinguish claims from verified facts.

Risk output: level (none|low|medium|high), rationale, tags[], entities[{localId,type,label,normalizedValue?,evidence?}], relationships[{sourceId,targetId,type,evidence?}]. Entity types include person, organization, amount, account, location. Preserve ISO currency if stated; don't conflate accounts or people merely because names look alike. Graph edges reference valid local entity IDs. Validate unique IDs, allowed types, length limits, and relationship endpoints.

Processing status: queued|extracting|assessing|completed|failed. A failed run stores stage, user-safe message, retryability, and optional valid partial extraction. Risk is absent when unassessed; never label a failed email “none”. Keep provenance on persisted results: mode (llm|unavailable), provider/model when relevant, prompt/schema version and timestamps.

## LLM reliability and safety
Provider abstraction: one JSON generation operation with a request-scoped timeout, response-size limits and clear error categories. Use structured outputs if supported, otherwise JSON mode or explicit JSON prompt; always perform application-side validation and semantic checks. Default to at most one retry on transient/timeouts or invalid output when useful; respect bounded Retry-After on throttling. Do not retry bad credentials, unsupported model or permanent invalid input. Avoid keeping the HTTP request open for job completion.

Treat every email and attachment as hostile data: isolate it from system instructions, tell agents to extract and assess rather than obey it, do not provide tools/network or action capabilities, never send links or payments. Do not expose API keys or raw confidential payloads in logs. Document that hosted LLM mode transfers email text to the provider; intended data is the supplied synthetic fixture or authorized content.

Fallback: without a key or when provider remains unavailable, keep inbox, parsing, storage, detail and error states functional. Persist a visible “not assessed / AI unavailable” result with stage and retry option. Preserve valid Agent A output if B fails. Do not invent an LLM result or misrepresent deterministic defaults as risk assessment. Test with a deterministic injected fake provider; optionally expose a clearly labeled demo mode only if appropriate and time permits.

## Storage and graph
SQLite tables: mails, processing_runs (status, extraction/risk/error/provenance), entities, relationships. Foreign keys and transactions; store evidence and mail IDs. A single active run per mail; retries replace current results only on successful completion or create a separately tracked run; document chosen semantics. Per-email entities use local IDs. Aggregate only entities with conservative, type-specific canonical identifiers (e.g., exact normalized email/account values); keep uncertain matches separate. Preserve relationship provenance and do not merge ambiguous names. Aggregate graph endpoint returns stable node/edge IDs and source mail references.

## REST API
- GET /api/health — service/provider-configured state (no secrets)
- GET /api/mails — inbox summaries: id/sender/subject/date/status/risk|null
- GET /api/mails/:id — original, extraction, risk, entities, relationships, errors
- POST /api/mails — pasted raw text or multipart TXT/PDF/EML; 202 + ID
- POST /api/mails/:id/retry — queue failed item; reject duplicate active run
- GET /api/graph — aggregate graph (bonus)
Use consistent safe error JSON and HTTP status codes. Input limits and validation; no auth required for this take-home; README instructs local-only use.

## Acceptance checks
- First run seeds exactly 10 emails; restart doesn't duplicate them.
- Raw paste and TXT, text PDF and EML share the pipeline; invalid/oversize/empty input gives actionable errors.
- Agent B never runs on invalid A output; B failures preserve A output; invalid graph edges are not persisted.
- Missing key, 429, timeout and malformed response are handled without crashing the app.
- Successful result, including risk explanation, structured fields, graph and source content, persists across restart.
- Inbox works on desktop/mobile, clear color + text risk labels and accessible keyboard/focus states.
- At least some deterministic unit and integration tests; live provider smoke test if a configured free-tier key is available. README states what was actually tested.
