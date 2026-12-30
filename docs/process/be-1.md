# BE-1 · Codex (GPT-6) · feature/ingestion-api

## 2026-12-30T09:33:00+02:00 — Baseline check

Prompt received verbatim

```text
You are BE-1, the Backend Engineer.

Read AGENTS.md, docs/candidate_task_brief.md and
docs/CONTRACT_FREEZE.md.

Retrieve your detailed assignment using:
git --no-pager show origin/docs/agent-workflow:docs/IMPLEMENTATION_HANDOFF.md

Follow the common instructions, coordination decisions
and BE-1 assignment.

Implement ingestion, SQLite storage and REST API.
Run npm ci, implement your assigned functionality,
write and run tests, and verify type checking.

Work autonomously within your assigned scope.
Respect frozen contracts and file ownership.

Document your actual work in docs/process/be-1.md.
Commit your changes locally. Do not merge or push.
Report completion, tests and any blockers.
```

Read the brief, instructions, freeze, approved ARCHITECTURE.md and PLAN.md,
review, handoff, schemas, ports, scaffold and process guidance. The handoff
assigns BE-1 the ingestion, storage and API directories, their named server
tests and this log. The architect wires seeding and handles JSON parser
errors at integration. BE-2 owns worker startup and processing.

```
$ git status --short --branch
## feature/ingestion-api
$ git rev-parse HEAD
98137ecd5e9024798888999e160f5b8419b7fa56
$ git --no-pager show origin/docs/agent-workflow:docs/IMPLEMENTATION_HANDOFF.md
# Implementation handoff | Mail Risk Intelligence
$ node -v
v24.19.0
$ npm -v
11.17.0
```

## 2026-12-30T09:37:25+02:00 — Install and ingestion

- First `npm ci` failed with `EPERM: operation not permitted, symlink` for the web workspace. `npm ping --fetch-retries=0 --fetch-timeout=5000` reported `getaddrinfo ENOTFOUND registry.npmjs.org`. Retried `npm ci` with escalation. Output included `added 332 packages, and audited 336 packages in 11s`, `10 vulnerabilities (1 moderate, 7 high, 2 critical)`, deprecated whatwg-encoding and esbuild allow-scripts warnings. Dependencies remain frozen. Coordinator should review the audit findings.
- Inspected the installed parsers. The initial mailparser/lib lookup missed because this version ships dist/esm. Its invalid Date fallback uses the current time, so I parse original date headers separately. Used UTF-8 for TXT and decoded MIME for EML. Pasted and TXT header parsing leaves bare bodies intact. All inputs use the same canonical validation and truncation flags.
- Changed server/src/ingestion/index.ts, server/src/ingestion/pdf.ts and server/test/ingestion.test.ts. `npm run typecheck --workspace server` exited 0 on the first implementation.
- `npm run test --workspace server -- ingestion.test.ts` twice reported `Tests  1 failed | 6 passed (7)` on a generated valid PDF, including after trying a separate Buffer. Switched to a Uint8Array and the pinned dependency's bundled PDF.js text reader directly with dynamic evaluation disabled. This also avoids the wrapper silently treating page failures as empty text. Same command then reported `Tests  7 passed (7)`. The broken PDF case emitted `Warning: Indexing all PDF objects` from the library.

## 2026-12-30T09:40:27+02:00 — SQLite and first router pass

- Replaced server/src/storage/index.ts and added server/src/storage/canonicalKey.ts and server/test/storage.test.ts. Used synchronous transactions, a per-assessment local ID map, SQL foreign key cascades and a conditional terminal-to-queued reset retaining attempts. Sort by SQLite julianday to compare offsets. Kept crash recovery separate from manual retry so interrupted extraction data survives recovery.
- `npm run typecheck --workspace server` passed after storage. `npm run test --workspace server -- storage.test.ts` reported `Tests  6 passed (6)`. Used disposable SQLite files in the worktree, including a test-only trigger to abort an edge insert after entity replacement. Verified the prior record survived unchanged.
- Replaced server/src/api/router.ts. `npm run typecheck --workspace server` reported TS2345 four times because Express inferred `string | string[]` from the dynamic route. Specified the single ID parameter in the route generics.

## 2026-12-30T09:44:16+02:00 — Verification and local handoff

Implementation commit `63c22e106b48eaaad587677c95177d449a838e3d` on `feature/ingestion-api`. About 11 minutes from the first local timestamp to this handoff check, excluding final log editing. This measures the agent session only. No candidate correction or contract change during this run.

### Changed files

- server/src/ingestion/index.ts, pdf.ts and pdf-worker.mjs normalize seed, paste, TXT, EML and PDF. Added the worker after the malformed PDF emitted a parser warning. It discards parser output streams, has a 5-second timeout and a 128 MiB V8 old-generation limit per PDF. Valid pages without text produce an attachment note. Standalone text PDFs use the mail body. For MIME attachments, unsupported formats or unreadable files retain metadata and a note. No OCR. The worker limits resource use but is not a security sandbox.
- server/src/storage/index.ts and canonicalKey.ts implement the frozen repository including graph row persistence, conservative merge keys, queue recovery and retry. Full originals here mean canonical body and attachment text, not binary files. A manual retry replaces the prior run's results and graph in place, keeping the attempt count. Only a successful assessment sets risk.
- server/src/api/router.ts handles health, listing, detail, creation and retry. Health uses E001 to detect the supplied seed set rather than treating any user upload as evidence of seeding. A custom seed set without E001 would report false. The aggregate graph is gated by PLAN.md and the handoff. Its endpoint returns a safe 404 while disabled. Per-mail graphs are available in detail.
- server/test/ingestion.test.ts, storage.test.ts and api.test.ts add 19 offline tests. This log is docs/process/be-1.md.

### Observed checks

- `npm run test --workspace server -- api.test.ts` reported `Tests  5 passed (5)` before the extra EML and seeded health case. `npm run typecheck --workspace server` then exited 0.
- `npm run test --workspace server -- ingestion.test.ts` after moving parsing into the worker reported `Tests  7 passed (7)` without the diagnostic.
- `npm run typecheck` ran `tsc --noEmit` for contracts, server and web successfully. `npm test` and `npm run build` produced these excerpts.

```
$ npm test
 ✓ test/contracts.test.ts (8 tests) 6ms
 ✓ test/ingestion.test.ts (7 tests) 364ms
 ✓ test/storage.test.ts (6 tests) 393ms
 ✓ test/api.test.ts (6 tests) 189ms
      Tests  27 passed (27)
 ✓ src/App.test.tsx (1 test) 50ms
      Tests  1 passed (1)
$ npm run build
✓ 27 modules transformed.
✓ built in 464ms
```

- `git add --` with the nine BE-1 implementation and test paths initially failed with `index.lock': Permission denied` because linked Git metadata is outside the worktree. Retried with escalation. Git warned about LF to CRLF conversion. `git diff --cached --check` emitted no errors. `git commit -m "Implement mailbox ingestion, transactional SQLite storage and queued REST endpoints"` reported `9 files changed, 1028 insertions(+), 146 deletions(-)`. The log follows in a separate local commit.

### UI examples

Ran a synthetic Supertest smoke check with `node --import tsx --input-type=module`, an in-memory database and a no-op notify double. Request examples below use a placeholder for pasted content. Responses are observed output. No LLM calls.

```http
POST /api/mails
Content-Type: application/json

{"source":"paste","text":"<message text>"}

202 {"id":"8a2cc06a-d076-48b8-92a3-9c35b96a5b60","status":"queued"}

GET /api/mails
200 {"mails":[{"id":"8a2cc06a-d076-48b8-92a3-9c35b96a5b60","sender":null,"subject":null,"sentAt":null,"receivedAt":"2026-12-30T07:43:49.006Z","status":"queued","riskLevel":null,"riskTags":[],"attachmentCount":0,"provenanceMode":null}],"processing":true}

POST /api/mails/8a2cc06a-d076-48b8-92a3-9c35b96a5b60/retry
409 {"error":{"code":"conflict","message":"This message is already being processed.","retryable":false}}

POST /api/mails
Content-Type: multipart/form-data (file field named file, demo.txt)

202 {"id":"4da2e3c6-0a54-4288-a7c6-cbd388f29e3a","status":"queued"}
```

Poll every two seconds while processing is true. Refresh the selected detail with `GET /api/mails/{id}`. A terminal run can be retried with the same retry route and returns 202 queued. Simultaneous retry tests observed one 202, one 409 and one notification.

### Integration dependencies

No BE-1 blocker. The architect must import `seedMailbox` from `./ingestion/index.js` and call `seedMailbox(storage, config.seedFile)` after recovery and before the single `pipeline.start()` in server/src/index.ts. The router only calls `pipeline.notify()` after a committed insert or retry. Integrate BE-2 for actual processing. Test real startup, blank credentials and provider behavior separately.

The architect also owns JSON middleware before the router. Map malformed and oversized JSON to safe 400/413 envelopes and avoid logging request bodies there. This branch alone still has the scaffold's generic handling for parser errors. The API tests cover valid JSON with invalid fields or oversized paste text, plus multipart errors. No live provider, browser, or integrated worker test was run here. No merge or push.
