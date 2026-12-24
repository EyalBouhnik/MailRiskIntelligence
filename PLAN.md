# Implementation plan

## Working agreement
Candidate approves scope and architecture. Each coding agent has an explicit folder/contract and reports changed files, tests executed, blockers and assumptions. Prefer small commits; use isolated branches/worktrees if agents run simultaneously. No edits outside this repository. No agent changes shared interfaces, dependency choices or another owner's files without coordination.

## Time box — 5h45 target (actual elapsed time recorded separately)
| Phase | Target | Owner |
| --- | ---: | --- |
| 1. Design and scaffold | 30 min | Candidate + architect |
| 2. Backend and agent pipeline | 90 min | Backend / pipeline agents in parallel where safe |
| 3. Frontend and graph | 90 min | Frontend agent |
| 4. Integration and tests | 60 min | Candidate / QA agent |
| 5. Fixes and polish | 45 min | Relevant owners |
| 6. README and process review | 30 min | Candidate |

## Execution order
- [ ] Candidate approves architecture and free-tier/provider choice; initialize Git and baseline commit.
- [ ] Architect scaffolds npm workspaces (or equivalent small monorepo), TypeScript, shared contracts, scripts and .env.example; settle API DTOs with all owners before parallel edits.
- [ ] Backend: ingestion + SQLite repo + API + idempotent seeding + parser tests. Stub pipeline behind agreed interface.
- [ ] Pipeline: implement distinct prompts and agent outputs with provider adapter, validation, bounded retry, recoverable states, and deterministic failure-path tests.
- [ ] Frontend: design responsive inbox/details/ingestion/status interfaces against agreed DTOs; no fake production risk badges.
- [ ] Integrate pipeline and backend; verify persistence and retry semantics. Run actual build, typechecks and tests.
- [ ] Graph bonus: implement conservative aggregation plus pan/zoom/node connections only after core acceptance checks pass.
- [ ] QA: seed count, all input types, API, failure cases, invalid graph edges, responsive viewport, restart.
- [ ] Candidate reviews changes; makes real corrections or records approval with evidence.
- [ ] README: reproducible setup, architecture, tradeoffs, provider/fallback, tests, limitations, honest elapsed time.
- [ ] PROCESS: actual prompts, AI tool usage, decisions, autonomous work and interventions, evidence; no invented events.
- [ ] Final delivery: repo or ZIP; remove secrets, DB/runtime artifacts and unnecessary private candidate materials.

## First agent handoff
You are the implementation architect. Read docs/candidate_task_brief.md, ARCHITECTURE.md, PLAN.md and AGENTS.md. Review the design against the brief, identify conflicts or unnecessary complexity, then propose a concise scaffold and contract freeze. Do not implement the product yet. Return the intended files, module boundaries, dependency decisions, acceptance tests and unresolved questions for candidate approval. Record the actual handoff, feedback and decisions in PROCESS.md.
