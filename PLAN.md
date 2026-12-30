# Implementation plan

Approved architecture: [ARCHITECTURE.md](ARCHITECTURE.md).
Frozen contracts and agent instructions: [docs/CONTRACT_FREEZE.md](docs/CONTRACT_FREEZE.md).

## Working agreement

The candidate approves scope and architecture. Each coding agent owns an explicit set
of paths (contract freeze §3) and reports changed files, tests actually executed,
blockers and assumptions. Small commits. No agent edits shared contracts, dependency
choices, the SQLite schema or another owner's files without coordination. No edits
outside this repository. Every agent appends to `docs/process/<agent-id>.md` as it
works — `PROCESS.md` is curated from those logs, not written from memory at the end.

## Two different clocks

The brief asks how long this took. Those are two numbers and conflating them would
misrepresent the work:

- **Candidate focused time** — the honest answer to the brief: reviewing, deciding,
  integrating, testing and writing. This is what gets reported as "time spent".
- **Agent execution time** — aggregate model wall-clock across all agents. Larger than
  the candidate figure and largely parallel, so it is neither a substitute for it nor
  additive to it.

Both are recorded per session in `PROCESS.md`. The estimates below are *targets*; the
actual measured values go in `PROCESS.md` and the README, and only measured values
appear in the submission.

| Phase | Candidate (target) | Agent exec (target) | Owner |
| --- | ---: | ---: | --- |
| 0. Contract freeze + scaffold | 20 min | 45 min | Architect |
| 1. Ingestion / storage / API | 15 min | 75 min | BE-1 |
| 2. LLM / agents / pipeline | 15 min | 75 min | BE-2 |
| 3. Inbox / detail / ingestion UI | 15 min | 80 min | FE-1 |
| 4. Integration, live smoke, fixtures | 45 min | 20 min | Candidate |
| 5. Graph (bonus, gated) | 10 min | 30 min | FE-2 |
| 6. Polish and fixes | 20 min | 25 min | Owners |
| 7. README + PROCESS curation | 35 min | 15 min | Candidate |
| **Total** | **≈ 2 h 55** | **≈ 6 h 05** | |

Phases 1–3 run in parallel, so expected elapsed calendar time is roughly 3 h 30 – 4 h.
Phase 4 is the acceptance gate: the graph does not start until the ten core checks in
contract freeze §11 pass, and it is the first thing cut if anything slips.

## Execution order

- [x] Candidate approves architecture, provider choice and parallel-agent plan.
- [x] **Phase 0 — architect:** review applied to ARCHITECTURE.md and PLAN.md; npm
      workspaces scaffolded; dependencies installed and verified; shared Zod contracts,
      SQLite schema, port interfaces and stubs written; `.env.example` added; file
      ownership fixed; scaffold typechecks, tests pass, builds and boots.
- [ ] **Phase 1 — BE-1:** ingestion (seed/paste/txt/pdf/eml), SQLite `StorageRepo`,
      idempotent seeding, REST handlers, parser and storage tests.
- [ ] **Phase 2 — BE-2:** provider adapter, fixture provider, JSON salvage, both agent
      prompts, pipeline orchestration with bounded retry and recoverable states,
      deterministic failure-path tests.
- [ ] **Phase 3 — FE-1:** inbox, detail view, entities/relationships panel, paste/upload
      form, loading/empty/error states, responsive down to 320px, keyboard and focus.
- [ ] **Phase 4 — candidate:** integrate, run the ten acceptance checks, live Groq smoke
      test once the key is in place, record `data/llm_fixtures.json` from that real run.
- [ ] **Phase 5 — FE-2 (gated):** aggregate graph with pan/zoom/click-to-connections.
- [ ] **Phase 6:** fixes and polish by the owning agent.
- [ ] **Phase 7 — candidate:** README (setup, architecture, tradeoffs, provider and
      fallback, what was actually tested, limitations, honest time) and PROCESS.md
      curated from the per-agent logs.
- [ ] **Delivery:** remove secrets, database and build artifacts; confirm a clean clone
      installs and runs from the README alone.

## Risks being actively managed

| Risk | Current state |
| --- | --- |
| PDF text extraction overruns | `pdf-parse@1.1.1` pinned and installed. Hard 25-min box for BE-1; fallback is an honest "no extractable text" note, not a failure |
| Groq model id goes stale | `LLM_MODEL` configurable, surfaced by `/api/health`, README note. Candidate confirms a current id in Phase 4 |
| No live smoke test | Key handled separately; scaffolding did not block on it. If it never arrives, the README says plainly that the live path was not exercised |
| Parallel agents collide | Disjoint file ownership; frozen files listed explicitly; architect is the only writer of `shared/`, ports, schema and tokens |
| Graph eats core time | Hard gate behind the Phase 4 acceptance checks |
