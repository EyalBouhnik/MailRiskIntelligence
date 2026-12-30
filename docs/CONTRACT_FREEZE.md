# Contract Freeze — Mail Risk Intelligence

**Frozen:** 2026-12-25 (end of Phase 0)
**Authority:** the task brief wins over this document; this document wins over any agent's preference.
**Status:** scaffold verified — all three workspaces typecheck, 9 tests pass, `npm run build` succeeds, the server boots and answers `/api/health`.

Read this file completely before touching code. If a contract blocks you, **stop and request a change** — do not work around it, and do not edit a frozen file.

---

## 1. Ground rules for every implementation agent

1. **Stay in your lane.** Edit only the paths your row owns in §3. Never edit `shared/`, any `package.json`, `tsconfig*.json`, `server/schema.sql`, `server/src/ports/`, `.env.example`, or `web/src/styles/tokens.css`.
2. **Replace your stub wholesale.** Every stub file names its owner in a header comment and throws `NOT_IMPLEMENTED`. Delete the stub body; keep the exported signature.
3. **Never fabricate.** No invented sender/date/subject, no default risk level, no placeholder assessment, no mock data presented as a real result, no test output you did not actually produce.
4. **Mail content is hostile input.** Never fetch a link, never execute attachment content, never give an agent tools or network access, never log a key or a raw payload.
5. **Run the smallest relevant tests before handoff** and report what actually ran.
6. **Log your work** to `docs/process/<your-agent-id>.md` as you go — verbatim prompt received, files changed, commands run with real output, assumptions, blockers. `PROCESS.md` is a graded deliverable and the candidate curates it from these files.
7. **Scope discipline.** Build what the brief asks for. No feature the brief does not name.

---

## 2. Decisions already made (do not relitigate)

| Decision | Value |
| --- | --- |
| Track | Full-stack / pipeline-focused |
| LLM provider | Groq primary (OpenAI-compatible). Key is set up separately — **do not block on it** |
| Provider adapter | ONE `OpenAICompatProvider` covers Groq and Ollama; plus `FixtureProvider` and `NullProvider` |
| Database | `node:sqlite` (`DatabaseSync`), built into Node ≥22.5. No native build, no ORM |
| Runtime | Node 24.19.0 / npm 11.17.0 verified. `engines: node >= 22.5` |
| Server execution | `tsx` runs TypeScript directly; there is no server build step (`typecheck` = `tsc --noEmit`) |
| Shared package | `@mri/contracts`, source-only, no build step, resolved via the npm workspace symlink |
| Styling | Plain CSS with custom properties in `web/src/styles/tokens.css`. No framework |
| Graph library | Cytoscape.js (already installed) |
| Retry model | One `processing_runs` row per mail (1:1); retry overwrites in place. No run history |
| Polling | Client polls `GET /api/mails` every 2 s while `processing` is true. No SSE |
| Cross-email reasoning | **Explicit non-goal.** No RAG, no retrieval, no cross-email agent |

---

## 3. File ownership

Disjoint by construction: no two agents own the same file.

| Path | Owner | Notes |
| --- | --- | --- |
| `shared/**` | **Architect — FROZEN** | Import only. Never edit |
| `server/src/ports/**` | **Architect — FROZEN** | The three cross-lane interfaces |
| `server/schema.sql` | **Architect — FROZEN** | Implement against it; do not change it |
| `server/src/config.ts`, `server/src/errors.ts`, `server/src/index.ts` | **Architect** | Composition root + env + error envelope. Coordinate before editing |
| `server/src/ingestion/**` | **BE-1** | |
| `server/src/storage/**` | **BE-1** | |
| `server/src/api/**` | **BE-1** | |
| `server/src/llm/**` | **BE-2** | |
| `server/src/agents/**` | **BE-2** | |
| `server/src/pipeline/**` | **BE-2** | |
| `server/test/contracts.test.ts` | **Architect** | |
| `server/test/ingestion*.test.ts`, `storage*`, `api*` | **BE-1** | |
| `server/test/llm*.test.ts`, `agents*`, `pipeline*` | **BE-2** | |
| `web/src/styles/tokens.css` | **Architect — FROZEN** | Use the tokens; do not add hex values elsewhere |
| `web/src/api/client.ts`, `web/src/main.tsx` | **Architect** | Transport + entry. Coordinate before editing |
| `web/src/App.tsx`, `web/src/components/**` | **FE-1** | |
| `web/src/graph/**` | **FE-2** | Bonus, gated |
| `data/llm_fixtures.json` | **Candidate (recorded in Phase 4)** | Real captured responses only |
| `docs/process/<agent-id>.md` | each agent | Own file only |

**Integration seam:** `server/src/index.ts` already wires `createStorage` → `createPipeline` → `createApiRouter`. BE-1 and BE-2 each replace their own factory's internals; the wiring does not change. The one `TODO(BE-1)` in that file marks where idempotent seeding goes.

---

## 4. Frozen data contracts

All in `shared/src/`, re-exported from `@mri/contracts`. `CONTRACT_VERSION = '1.0.0'`.

| Concern | Schema | File |
| --- | --- | --- |
| Canonical mail | `CanonicalMailSchema`, `AttachmentSchema`, `SeedFileSchema` | `mail.ts` |
| Agent A output | `ExtractionResultSchema`, `FactSchema` | `extraction.ts` |
| Agent B output | `RiskAssessmentSchema`, `EntitySchema`, `RelationshipSchema` | `risk.ts` |
| Lifecycle | `ProcessingStatusSchema`, `ProvenanceSchema`, `PipelineErrorSchema` | `processing.ts` |
| Graph | `GraphResponseSchema` | `graph.ts` |
| HTTP DTOs | `MailSummarySchema`, `MailDetailResponseSchema`, … | `api.ts` |
| Limits | `MAX_UPLOAD_BYTES`, `MAX_BODY_CHARS_TO_MODEL`, … | `limits.ts` |

### Points that are easy to get wrong

- **Absent metadata is `null`.** Ingestion never invents a sender, date or subject.
- **Seed ids are the idempotency key.** `E001`…`E010` are kept verbatim; paste/upload get `crypto.randomUUID()`.
- **`RiskAssessmentSchema` enforces semantics, not just shape.** Duplicate entity `localId`s, self-loops and relationships pointing at undeclared entities all fail validation. A bad graph is rejected whole, never silently pruned. Five Phase 0 tests already prove this.
- **Open-but-validated vocabularies.** Risk tags are lower-kebab-case, relationship types lower_snake_case, both regex-checked. `SUGGESTED_RISK_TAGS` and `SUGGESTED_RELATIONSHIP_TYPES` are prompt vocabulary, **not** allow-lists — the model may extend them in the same form. A closed enum would fail on reasonable new categories; a free string would let junk into the graph.
- **`normalizeRiskCandidate()` only trims and lowercases.** It never supplies a missing field. Run it before `RiskAssessmentSchema.parse`.

---

## 5. Processing lifecycle

```
queued ──► extracting ──► assessing ──► completed
              │               │
              │               └──► failed      (Agent B unrecoverable; EXTRACTION PRESERVED)
              └──────────────────► failed      (Agent A unrecoverable)

queued ──────────────────────────► unassessed  (no provider configured, or fixture miss)
```

- **`unassessed` is terminal and is NOT a risk level.** It means the item was ingested and stored correctly but no AI assessment exists. It must never render as risk "none". `riskLevel` stays `null`.
- **Agent B never runs on an invalid Agent A result.**
- **A valid extraction is persisted before Agent B is called**, so a B failure still leaves it visible in the detail view.
- **Retry:** at most `LLM_MAX_RETRIES` (1), and only for `LlmError.retryable` (kind `transient`) or a single invalid-output response. Never retry `auth`, `model_unavailable`, `invalid_request`, `response_too_large`, `fixture_miss` or `not_configured`. Honour `Retry-After` up to `LLM_MAX_RETRY_AFTER_MS`.
- **Boot recovery:** `requeueInterruptedRuns()` returns anything left `extracting`/`assessing` to `queued`. Already called in `server/src/index.ts`.
- **Concurrency is 1** (`PIPELINE_CONCURRENCY`) to stay inside free-tier rate limits.
- **Seeding:** insert all 10 mails synchronously as `queued` so the inbox has content immediately, then let the worker drain in the background. First run makes 20 LLM calls at concurrency 1 — roughly 60–90 s before every badge appears. This is expected; document it in the README.

---

## 6. JSON handling — strict first, then controlled recovery

Candidate decision, implemented in `server/src/llm/jsonSalvage.ts`:

1. `JSON.parse(raw)` on the unmodified response. On success, use it as-is — no rewriting.
2. **Only on failure**, one bounded recovery attempt: strip a ```` ```json ```` fence, then scan for the first balanced top-level `{…}` and parse that.
3. If recovery fails, the response is invalid. Do not guess, do not repair fields, do not hand a partial object to validation.

`parseModelJson` returns `{ value, salvaged }` so tests and provenance can distinguish a clean response from a salvaged one.

---

## 7. Fixture mode — explicit and labelled

Candidate decision. `FixtureProvider` replays `data/llm_fixtures.json`, keyed by `LlmRequest.fixtureKey` (a stable hash of the exact content sent).

- It is **only** active when `LLM_PROVIDER=fixture` is set explicitly. It is never a silent fallback.
- **A miss must throw `LlmError('fixture_miss')`.** A new email in fixture mode becomes `unassessed` with an honest message. It must never receive a synthesised assessment.
- Every replayed result stores `provenance.mode = 'fixture'`, which `MailSummary.provenanceMode` exposes and the UI must badge visibly.
- Recordings are captured from real provider runs in Phase 4. Nothing hand-written goes in that file.

---

## 8. Canonical key rules (cross-mail aggregation)

`entities.canonical_key` decides what the aggregate graph merges. **`NULL` means never merge** — the entity becomes its own single-mail node.

| Entity type | Canonical key | Notes |
| --- | --- | --- |
| `person` | Exact lowercased email address when present; otherwise exact lowercased label | No fuzzy or partial name matching, ever |
| `organization` | Exact lowercased email domain when present; otherwise exact lowercased label | |
| `account` | Digits-only value **only if** it has ≥ `MIN_FULL_ACCOUNT_DIGITS` (8) digits | **Candidate decision: partial or masked account numbers are NEVER a merge key.** "ending 6621", "****9902" → `NULL` |
| `amount` | Always `NULL` | An amount is a measurement, not an identity |
| `location` | Exact lowercased label | |

Rationale: a missed merge shows two nodes; a wrong merge invents a false connection between real people, accounts or companies — far worse for a risk tool.

> **Correction to the Phase 0 review:** an earlier draft said the E004 ↔ E009 Northgate pattern surfaces by merging account entities. Under this rule it does not, and must not — those accounts are identified only by their last four digits. It surfaces because both mails resolve to the same **organization** node (`northgate-suppliers.com`), which then links to **two distinct account nodes**. Same insight, no unsafe merge.

---

## 9. HTTP API

Base path `/api`. Route table lives in `API_ROUTES` (`shared/src/api.ts`) — use it, do not retype paths.

| Method | Path | Request | Success |
| --- | --- | --- | --- |
| GET | `/api/health` | — | `200 HealthResponse` |
| GET | `/api/mails` | — | `200 { mails, processing }` |
| GET | `/api/mails/:id` | — | `200 { mail, run }` |
| POST | `/api/mails` | JSON `{source:'paste',text}` **or** multipart field `file` | `202 { id, status }` |
| POST | `/api/mails/:id/retry` | — | `202 { id, status }` |
| GET | `/api/graph` | — | `200 GraphResponse` |

- Any other content type on `POST /api/mails` → **415**. Over `MAX_UPLOAD_BYTES` → **413**. Empty body → **400 `empty_input`**.
- Retry on a mail with an active (non-terminal) run → **409 `conflict`**.
- POST never waits for processing.
- Inbox sort: `sentAt` DESC, nulls last, then `receivedAt` DESC. (E009 is dated 2026-05-04, so ordering is observable in the fixture.)
- **Error envelope, always:** `{ error: { code, message, retryable, details? } }`. `code` from `ErrorCodeSchema`, status from `ERROR_CODE_STATUS`, `message` user-safe — never a stack trace, provider payload, key or raw mail content. Use `AppError` + `sendError` from `server/src/errors.ts`.

---

## 10. Frontend contract

- **Mobile-first.** The narrow layout is the default; one breakpoint at `--bp-wide` (48rem). No horizontal page scroll at 320px.
- **Use the tokens.** No hardcoded hex, px spacing or font size outside `tokens.css`.
- **Risk is never colour alone** — always colour plus a text label. `unassessed` renders as "Not assessed", never as "None".
- **Fixture provenance must be visible** when `provenanceMode === 'fixture'`.
- **Keyboard and focus:** every interactive element reachable by keyboard with a visible `:focus-visible` ring; the inbox list is navigable.
- **Four states per view:** loading, empty, error, populated. All four are graded.
- Use `web/src/api/client.ts` for every call — it validates responses against the shared schemas, so a contract break surfaces as a clear error rather than an undefined field inside a component.

---

## 11. Acceptance checks

Core (all must pass before the graph is started):

1. First run seeds exactly 10 mails; restart does not duplicate them.
2. Paste, `.txt`, text `.pdf` and `.eml` all flow through the same pipeline.
3. Invalid, oversize and empty input produce actionable errors in the frozen envelope.
4. Agent B never runs on an invalid Agent A result.
5. An Agent B failure preserves the stored extraction.
6. A relationship with a dangling endpoint is never persisted.
7. Missing key, 429, timeout and malformed JSON are each handled without crashing.
8. A completed result survives a restart.
9. Inbox and detail usable at 320px and on desktop; risk shown as colour + text; keyboard navigable.
10. `npm run typecheck`, `npm test` and `npm run build` all pass.

Bonus (gated on all of the above): aggregate graph with pan, zoom and click-to-see-connections.

### Minimum test set

Architect (done, 8 tests in `server/test/contracts.test.ts` + 1 web smoke test): dangling endpoint rejected, duplicate localId rejected, unknown entity type rejected, self-loop rejected, `"High"` normalises, missing level not invented, `unassessed` terminal.

- **BE-1:** `.eml` header+body parse · oversize/empty/wrong-type rejection · idempotent seeding (twice → 10) · `POST /api/mails` paste → 202 → polls to terminal · `GET /api/mails/:id` shape.
- **BE-2:** `parseModelJson` on fenced output · on prose-wrapped output · fake-provider happy path end-to-end · B-fails-preserves-A · timeout → `failed` + `retryable` · malformed JSON → exactly one retry → `failed` · fixture miss → `unassessed`.
- **FE-1:** risk badge renders level text + colour · inbox empty state · `unassessed` does not render as "None".

---

## 12. Commands

```bash
npm install            # from the repository root
npm run dev            # server (3001) + web (5173) together
npm run typecheck      # all three workspaces
npm test               # server + web
npm run build          # typecheck + production web bundle
npm start              # server only
```

**Known install warning:** npm 11 prints `allow-scripts` warnings for esbuild's postinstall. The platform binary is installed correctly regardless and `vite`/`tsx`/`vitest` all work — verified in Phase 0. No action needed.

---

## 13. Open items

| # | Item | Owner | When |
| --- | --- | --- | --- |
| 1 | Groq API key in `.env` | Candidate | Before Phase 4 live smoke test |
| 2 | Record `data/llm_fixtures.json` from a real run | Candidate | Phase 4 |
| 3 | Confirm a current Groq model id (defaults go stale) | Candidate | Phase 4 |
| 4 | Decide whether FE-2/graph runs at all | Candidate | After the Phase 4 gate |
