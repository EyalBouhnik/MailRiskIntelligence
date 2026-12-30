# FE-1 process log

## 2026-12-30T09:38+09:00 to 09:47+09:00 — Inbox, detail, ingestion UI

Tool: Claude Code (Opus 5.6). Branch `feature/inbox`, baseline `98137ec`.

**Prompt received (verbatim):**

> You are FE-1, the Frontend Engineer for the
> Mail Risk Intelligence project.
>
> Read AGENTS.md, docs/candidate_task_brief.md and
> docs/CONTRACT_FREEZE.md.
>
> Retrieve your detailed assignment using:
> git --no-pager show origin/docs/agent-workflow:docs/IMPLEMENTATION_HANDOFF.md
>
> Follow the common instructions, coordination decisions
> and FE-1 assignment.
>
> Build a polished, professional, enterprise-grade
> compliance and risk intelligence dashboard using
> React and TypeScript.
>
> Implement:
> - Responsive inbox with color-coded risk badges.
> - Email detail view with original content.
> - Structured AI extraction results.
> - Risk assessment, rationale and tags.
> - Entities and relationships visualization.
> - Email text input and file upload.
> - Processing indicators and automatic polling.
> - Retry functionality.
> - Loading, empty and error states.
> - Clear distinction between unassessed and safe emails.
>
> Design expectations:
> - Modern, clean enterprise SaaS appearance.
> - Strong visual hierarchy and consistent typography.
> - Professional risk-based color palette.
> - Excellent usability and accessibility.
> - Responsive desktop and mobile layouts.
> - Use the existing design tokens.
>
> Use the existing API client and frozen contracts.
> Use deterministic test data for isolated development.
> Do not introduce mock production results.
>
> Defer the aggregate Knowledge Graph until integration.
>
> Run npm ci, relevant automated tests,
> type checking and production build.
>
> Work autonomously within your assigned scope.
> Respect frozen contracts and file ownership.
>
> Document your actual work in docs/process/fe-1.md,
> including prompts, decisions, corrections and test results.
>
> Commit your changes locally. Do not merge or push.
> Report completion, tests and any blockers.

A harness instruction during the session also asked for slow checks to be run in
parallel. No checks were dropped.

**Scope / changed:** `web/src/App.tsx`, `web/src/components/**`, this file. No frozen or
architect-owned file was edited.

**Decisions made by the agent:**

- `describeRisk()` in `ui/RiskBadge.tsx` is the only place status and level become a
  label. A level appears only for a completed run that has one. Unassessed and failed
  use a dashed outline, not a fill, and are counted as "Without assessment".
- Level `none` reads "No risk found", so it does not promise safety.
- Polling: one request at a time, 2 s after the previous one settles, only while
  `processing` is true. Superseded responses are ignored. A failed poll keeps the list
  on screen and polling continues.
- The open email refetches at most once per list update, until its run is terminal and
  agrees with the list.
- Hash URLs (`#/mail/:id`, `#/new`) make Back work on the one-pane mobile layout. No
  router dependency was added.
- Per-email relationships are an HTML branch map grouped by source entity. It reflows
  at 320px and is readable by screen readers. Cytoscape stays with FE-2.
- The overview strip shows counts only. No filter or search, since the brief names none.
- Times are shown in UTC and labelled.
- Mail and model text is rendered as text only: no HTML, no links.
- Retry is offered for `failed` and `unassessed`, including non-retryable errors (with a
  note), because a missing key can be fixed between attempts.

**Corrections during the work (found by the agent):**

- Narrow-only `display: none` rules out-ranked the desktop rules, so the inbox would
  have been hidden on desktop whenever an email was open. The first attempt at a fix
  used a Python script and did nothing, because Python is not installed. All 34 tests
  still passed, since jsdom does not do layout. Fixed with Node before the browser check.
- Added a test for a stale list response arriving after a submit, then removed the guard
  to confirm the test fails without it, and restored the guard.

**Commands actually run (final results):**

```
npm ci                             332 packages added; npm audit reports 10 vulnerabilities
                                   (1 moderate, 7 high, 2 critical), not investigated
npm run typecheck                  shared, server, web: exit 0
npm test --workspace web           3 files, 35 tests passed
npm test --workspace server        1 file, 8 tests passed (Phase 0 contract tests)
npm run build --workspace web      exit 0; JS 228.90 kB (68.64 kB gzip), CSS 14.43 kB
```

Browser check: the production build in headless Chrome against a throwaway stub API with
hand-written results, kept outside the repository. Checked 1440, 768 and 320px, and dark
mode at 1440px. No horizontal overflow. At 320px, opening an email moved focus to the
detail and Back returned it to the same row. Retry and paste were followed from queued to
completed while open. File upload was tested in jsdom only.

Token contrast (computed): lowest text pair used is 5.4:1 light, 6.2:1 dark.

**Limitations / known gaps:**

- Not run against the real backend, which is still stubs on this branch.
- No screen reader or automated accessibility audit was run. Chrome only.
- The frozen smoke test `web/src/App.test.tsx` passes but prints React `act(...)` warnings,
  because `App` now fetches on mount. Architect-owned, so left alone.
- An added email without a date sorts to the end of the inbox (frozen sort rule). The UI
  opens it straight after submission.
- Unsent pasted text is lost when navigating away from the form.

**Blockers or contract-change requests:** none.

**Integration notes:** no wiring needed; the UI uses the `/api` proxy. FE-2 can add a route
in `hooks/useRoute.ts` and render it in the pane in `App.tsx`.

**Candidate correction (if any):** none so far.
