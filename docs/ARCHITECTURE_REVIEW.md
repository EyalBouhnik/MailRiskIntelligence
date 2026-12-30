# Architecture Review — Mail Risk Intelligence

**Reviewer:** Lead Architect agent (Claude Opus 5, Claude Code session)
**Date:** 2026-12-24
**Inputs reviewed:** `docs/candidate_task_brief.md`, `ARCHITECTURE.md` (v0.1), `PLAN.md`, `AGENTS.md`, `PROCESS.md`, `README.md`, `data/mock_mailbox_data.json`
**Status:** recommendations delivered to candidate; **pending approval**. No application code written. No change yet applied to `ARCHITECTURE.md` or `PLAN.md`.

---

## Verdict

The proposed architecture is directionally right and unusually disciplined on the things this brief actually grades: failure modes, honest fallback, untrusted-input hygiene, and provenance. Its weaknesses are the opposite of the usual ones — it is **under-decided** in places where two parallel agents will invent conflicting answers, and it **under-weights the UI and `PROCESS.md` deliverables**, which are graded for every candidate regardless of track.

Nine changes are recommended before any implementation agent starts.

---

## 1. Gaps against the brief

### G1 — `PROCESS.md` is scheduled last; it is graded as a first-class deliverable

`PLAN.md` places PROCESS in Phase 6 (30 min, after everything else). The brief states: *"This is a real part of the grade, not a formality."* A `PROCESS.md` written at the end from memory is both weaker and — per `AGENTS.md` rule 4 — at risk of becoming retrospective fiction.

**Recommendation:** every agent appends to its own `docs/process/<agent-id>.md` **at handoff time**, recording the verbatim prompt it received, files changed, and the commands actually run with their real output. The candidate curates `PROCESS.md` from those logs at the end. Near-zero marginal cost during the run; highest-leverage change in this review.

### G2 — No design budget; "mobile-usable" is core spec, not bonus

`ARCHITECTURE.md` says "plain CSS or CSS modules" and nothing further. Even on the pipeline track, the brief grades README clarity, empty states, and explicitly **requires** narrow-viewport usability. A pipeline-perfect app rendered as an unstyled table loses cheap points.

**Recommendation:** allocate ~40 min and a single `tokens.css` — roughly 8 colour tokens, a 5-step spacing scale, a 4-step type scale, and a focus ring. Not a framework. Risk badges must carry text + colour + icon/shape, never colour alone (accessibility baseline, and the brief lists contrast explicitly).

### G3 — "What happens when we run it without a key" is answered, but weakly

The proposed fallback is `status: unassessed` / "AI unavailable". That is the honest answer and must remain the default. But a grader without a Groq key then sees an app demonstrating ingestion and nothing else — and that is the likely grader.

**Recommendation:** one mechanism solves three problems at once. Build a **`fixture` provider** replaying recorded real responses from `data/llm_fixtures.json`:

- it is the deterministic fake provider for every test (already wanted in `ARCHITECTURE.md`);
- it is the opt-in `LLM_PROVIDER=fixture` demo path for key-less graders;
- recordings are captured from real runs, and every persisted result carries `provenance.mode = "fixture"` with a visible banner in the UI.

Default with no key remains `unassessed`. Nothing is fabricated; the fixture is labelled everywhere it surfaces.

### G4 — First-run seeding is 20 serialised LLM calls

10 emails × 2 agents at concurrency 1 is roughly 60–90 s before any risk badge appears. `ARCHITECTURE.md` does not confront this.

**Recommendation:** seed all 10 rows synchronously as `queued` so the inbox has real content instantly; process in the background; the UI polls. Document the warm-up in the README. Rate limits are not the constraint (Groq free tier is ~30 req/min) — perceived startup latency is.

### G5 — Missing: JSON salvage from model output

The most common real-world "returns garbage" failure is absent from the document. Models wrap JSON in prose or triple-backtick fences even in JSON mode.

**Recommendation:** a tested `extractJson(text)` helper in `server/src/llm/` — strip fences, scan for the first balanced `{...}`, then Zod. Additionally normalise `level` (trim + lowercase) **before** the enum parse, so `"High"` is not a spurious validation failure.

### G6 — No input size ceiling before the LLM call

Uploads are unbounded. Needs a truncation policy (suggested: 12k chars body, 8k per attachment), recorded on the item as `truncated: true` and surfaced in the detail view.

### G7 — No graph consumer contract and no graph time slot

The knowledge graph is a bonus hidden inside Phases 3/5 with no budget, so it either eats integration time or silently disappears.

**Recommendation:** an explicit 30-min slot that is explicitly the first thing cut, behind a hard gate — not started until all core acceptance checks are green.

---

## 2. Unnecessary complexity — cut or decide now

| Item | Current state | Recommendation |
| --- | --- | --- |
| **Multi-run retry history** | "replace current results **or** separately tracked run; document chosen semantics" | **Decide: 1:1.** One `processing_run` per mail; retry overwrites in place; entities + relationships deleted and reinserted in one transaction. Run history is scope creep. |
| **Interrupted-job recovery** | "restore interrupted queued/processing jobs on startup or mark retryable" | Collapse to one statement at boot: `UPDATE processing_runs SET status='queued' WHERE status IN ('extracting','assessing')`. Three lines — keep it. |
| **npm workspaces monorepo** | "npm workspaces (or equivalent small monorepo)" | Keep workspaces **for install + scripts only**. `shared/` is a *source-only* package with no build step, consumed by `tsx` on the server and a Vite alias on the client. No TS project references; no `dist` in the dependency graph. |
| **Two LLM providers** | Groq preferred, model configurable | **One `OpenAICompatProvider`.** Groq (`/openai/v1`) and Ollama (`localhost:11434/v1`) are both OpenAI-compatible — base URL + model + optional key covers two of the brief's three suggested options with one adapter. Gemini is not compatible; do not attempt it. |
| **Cytoscape.js** | "if core features pass" | **Keep.** Pan/zoom/click-to-select come for free, which is exactly the bonus requirement. Do not hand-roll d3-force in a 5-hour budget. |
| **Cross-email reasoning** | Not mentioned | **State as an explicit non-goal.** The fixture is self-contained: E004's attachment already names the old account (ending 6621) and the prior invoices, so per-email Agent B can flag the payment-detail change without retrieval. No RAG, no cross-email agent. |

**Note on the fixture data:** the aggregate graph is what surfaces the E004 ↔ E009 Northgate dual-account pattern (same supplier, same routing number, account ending 6621 → 9902). That is the README demo moment, and it is a product of conservative entity aggregation rather than of any additional agent.

---

## 3. Risks, ranked

| # | Risk | Mitigation |
| --- | --- | --- |
| R1 | **PDF text extraction eats an hour.** `pdf-parse` has a known debug-path bug; `pdfjs-dist` has ESM/worker friction in Node. | Pin `pdf-parse@1.1.1` *or* the `pdfjs-dist` legacy build. **Hard 25-min box.** Fallback: accept and store the PDF, show "no extractable text (likely scanned — OCR not supported)" as an explicit honest state, and let the item flow through the pipeline on whatever text exists. |
| R2 | **Hardcoded Groq model name goes stale.** Groq retires models on short notice; a submission reviewed weeks later may 404. | `LLM_MODEL` env with `llama-3.3-70b-versatile` as default, surfaced by `GET /api/health`, plus a README line: *"if the default model has been retired, set LLM_MODEL."* |
| R3 | **Native SQLite build fails on the grader's machine.** | Use **`node:sqlite`** (built into Node ≥22.5, zero dependencies, nothing to compile) with `"engines": {"node": ">=22.5"}`. Local toolchain is Node 24.19.0 / npm 11.17.0. `better-sqlite3` documented as the fallback. A grader's `npm install` cannot fail this way. |
| R4 | **Parallel agents collide on shared files.** | Contract freeze plus the file-ownership table in §5. After freeze, **only the architect** touches `shared/`, any `package.json`, or `schema.sql`. |
| R5 | **No real API key means the pipeline is never smoke-tested against a live model.** | Needs a candidate answer — see Q1 in §7. |
| R6 | **Time box blows out.** `PLAN.md` allots 30 min to design + scaffold; the freeze alone (contracts, schema, stubs, fixture provider, both configs) is 45–50. | Phase 0 → 50 min; cut Phase 5 polish from 45 → 25. The graph is the shock absorber. |

---

## 4. Frozen contracts

These are the only things parallel agents genuinely need to agree on. Everything else stays private to a module.

**Identity and ordering.** Seed items keep their fixture IDs (`E001`…`E010`) — that is the idempotency key. New items get `crypto.randomUUID()`. The inbox sorts by `sentAt` descending, nulls last. (Note E009 is dated 2026-05-04, earlier than the rest, so ordering is observable in the fixture.)

**`POST /api/mails`** accepts either:

- `application/json` → `{ "source": "paste", "text": "..." }`
- `multipart/form-data` → field `file`, ≤ 2 MB, `.txt` / `.pdf` / `.eml`

Both return `202 { id, status: "queued" }`. Any other content type → `415`.

**Polling.** One frozen mechanism: the client polls `GET /api/mails` every 2 s **while any item is non-terminal**, and stops otherwise. No per-item polling, no SSE.

**Error envelope.** Every non-2xx returns `{ error: { code, message, retryable } }`. `code` is a stable machine string; `message` is user-safe and never contains provider payloads or keys.

**Processing statuses.** `queued | extracting | assessing | completed | failed | unassessed`.

`unassessed` is recommended as a **distinct terminal state** rather than an overload of `failed`. The existing rule "never label a failed email `none`" is exactly right, and a separate state makes it enforceable in the type system instead of by convention.

**Storage shape.** Local entity IDs are resolved to real rows at insert time, so the graph never carries dangling references:

```
mails(id PK, source, sender, recipients_json, sent_at, subject, body,
      attachments_json, received_at, truncated)

processing_runs(mail_id PK -> mails, status, extraction_json, risk_json,
      error_stage, error_code, error_message, retryable,
      provider, model, mode, prompt_version, started_at, finished_at)

entities(id PK, mail_id -> mails, local_id, type, label,
      normalized_value, canonical_key, evidence)

relationships(id PK, mail_id -> mails, source_entity_id -> entities,
      target_entity_id -> entities, type, evidence)
```

`canonical_key` is the conservative aggregation key — exact normalised email address, account digits, or exact-match organisation label only. Uncertain matches remain separate nodes; never merge on name similarity. `GET /api/graph` groups by `canonical_key` and returns each node's source mail IDs.

---

## 5. Module boundaries and ownership

The architect commits interfaces **and no-op stubs** for `StorageRepo`, `LlmProvider` and `Pipeline` during the freeze, so BE-1 and BE-2 never block on each other.

| Path | Owner | May edit | Depends on |
| --- | --- | --- | --- |
| `shared/contracts/*` | **Architect (frozen)** | architect only | zod |
| `server/src/{ingestion,storage,api}/` | **BE-1** | own dir + own tests | shared, stubs |
| `server/src/{llm,agents,pipeline}/` | **BE-2** | own dir + own tests | shared, stubs |
| `web/src/**` except `graph/` | **FE-1** | own dir | shared (types only) |
| `web/src/graph/` | **FE-2** (bonus, gated) | own dir | shared, `/api/graph` |
| `*/package.json`, `schema.sql`, `.env.example` | **Architect** | architect only | — |
| `docs/process/<agent>.md` | each agent | own file only | — |

BE-1 and BE-2 both live inside `server/` but share no file. FE and BE are disjoint enough for separate worktrees if true concurrency is wanted; within `server/`, sequenced commits on one branch are cheaper than merging.

---

## 6. Revised plan

| Phase | Was | Now | Notes |
| --- | ---: | ---: | --- |
| 0. Contract freeze + scaffold | 30 | **50** | Architect, solo. Blocks everything. |
| 1. BE-1 ingestion / storage / API | 90 | **75** | parallel with BE-2 |
| 2. BE-2 llm / agents / pipeline | — | **75** | parallel with BE-1 |
| 3. FE-1 inbox / detail / upload + `tokens.css` | 90 | **80** | parallel with BE, against stub API |
| 4. Integration + real-key smoke + record fixtures | 60 | **50** | Candidate. **Acceptance gate here.** |
| 5. Graph (bonus) | — | **30** | Gated on Phase 4 green. First to be cut. |
| 6. Polish | 45 | **25** | |
| 7. README + PROCESS curation | 30 | **35** | From per-agent logs, not memory. |

Sequential total is approximately 5 h 40 of focused time; the three parallel streams compress wall-clock. Report both honestly, with real timestamps.

### Minimum test set

Roughly 14 tests — enough to satisfy "at least some tests" without gold-plating:

1. `.eml` header + body parse
2. Oversize / empty / wrong-type upload rejection
3. `extractJson` on fenced output
4. `extractJson` on prose-wrapped output
5. Agent B output with a dangling relationship endpoint is rejected
6. Unknown entity type is rejected
7. `level: "High"` normalises to `high`
8. Fake-provider happy path, end to end
9. Agent B failure preserves valid Agent A output
10. Timeout → `failed` + `retryable: true`
11. Malformed JSON → exactly one retry → `failed`
12. Seeding twice yields exactly 10 mails
13. `POST /api/mails` paste → 202 → polls through to `completed`
14. Risk badge renders level text + colour; inbox empty state renders

---

## 7. Questions requiring candidate decision before the freeze

**Q1 (blocks the pipeline stream).** Is there a working Groq API key available now? If yes, BE-2 smoke-tests live and real fixtures are recorded in Phase 4. If no, `fixture` mode becomes the primary demo path and the README must state plainly that the live path was never exercised.

**Q2.** Confirm the track is full-stack/pipeline, per `PROCESS.md`. The 40 min for `tokens.css` is reserved either way; say if it should go to the graph instead.

**Q3.** Are the agents in §5 real parallel Claude Code sessions or sequential runs? This determines whether worktrees are set up in Phase 0.

---

## 8. Deliberately left unchanged

The untrusted-input stance, provenance model, retry-category rules, and the "never fabricate a risk result" position in `ARCHITECTURE.md` v0.1 are the strongest parts of the document and directly answer what the brief asks. No changes proposed to any of them.
