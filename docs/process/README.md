# Per-agent process logs

`PROCESS.md` at the repository root is a graded deliverable. The candidate curates it
from these files at the end — writing it from memory afterwards is both weaker and
risks recording things that did not happen.

**Each agent appends to its own file only:** `docs/process/<agent-id>.md`
(`be-1.md`, `be-2.md`, `fe-1.md`, `fe-2.md`, `architect.md`).

Append an entry at every handoff, and whenever you are corrected. Keep it factual.

```markdown
## <ISO timestamp> — <short title>

**Prompt received (verbatim):**
> ...

**Scope:** which paths from the §3 ownership table.

**Changed:** file list.

**Commands actually run:**
```
$ npm test --workspace server
... real output, trimmed ...
```

**Assumptions:** ...
**Limitations / known gaps:** ...
**Blockers or contract-change requests:** ...
**Candidate correction (if any):** ...
```

Rules: real prompts and real output only. Never paste an API key, a `.env` file or raw
mail content beyond what is already in the committed fixture. If a command failed, record
the failure — a log showing a red test that was then fixed is worth more than a clean
one that was edited after the fact.
