
## Development decision — coordinating multiple AI coding agents

**Approved by the candidate on 2026-12-25.** Parallel implementation is planned.

I could have completed the assignment with one or two models. I chose to use several so I could demonstrate how I coordinate independent agents, review their work across models, and integrate their contributions into one working application. The brief asks me to document my AI workflow and leaves the number of models to me.

I will own the technical decisions and review the integrated result. Claude Code will coordinate architecture and integration. Codex will handle ingestion, storage and the API. Antigravity will implement the two-stage LLM pipeline. A separate Claude Code session will build the React UI. I will use ChatGPT Astra to review decisions and flag inconsistencies across deliverables.

The main cost is coordination time. We will agree on shared contracts before parallel work, give each agent explicit file ownership and use separate Git worktrees. At integration, I will check that a message can travel from the inbox through both agents and back to the UI, including the case where risk assessment fails after extraction succeeds. I will record the actual handoffs, corrections and test results as they happen.
