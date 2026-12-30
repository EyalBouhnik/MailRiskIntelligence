# Mail Risk Intelligence

Review a mailbox for potential compliance risks. Select a message to compare its original text with extracted facts, the risk rationale and relationships between people, companies and accounts. The app seeds ten fictional messages on first launch. Paste a message or upload a TXT, EML or text PDF (up to 2 MiB).

## Product walkthrough

[Watch the demo on Google Drive (3 min 29 s)](https://drive.google.com/file/d/18StRw5vqG5dAPxEfOJDm-ML7F8gdqF5K/view?usp=sharing) · [Run the examples locally](#try-the-ten-examples-without-an-api-key)

The video uses English captions and has no audio. It shows the running application with recorded Groq results for the ten fictional emails. The walkthrough starts with nine messages and adds the tenth as an EML upload. A fresh installation loads all ten automatically.

<details>
<summary>Video chapters</summary>

| Time | What to look for |
| --- | --- |
| 00:05 | Filter the inbox by risk. |
| 00:18 | Check a change of bank account against the attached invoice. |
| 00:47 | Inspect extracted facts and the supporting text. |
| 01:09 | Follow relationships between the sender, recipient and accounts. |
| 01:21 | Compare the earlier invoice manually. |
| 01:43 | Upload an EML and watch extraction and assessment. |
| 02:11 | Review a confidential wire request and a password reset warning. |
| 02:43 | Re-analyze a message while keeping the previous result visible. |
| 03:00 | Use the filters and detail view on a phone-sized screen. |

</details>

## Try the ten examples without an API key

Use Node.js 24. In a fresh checkout, create a file named `.env` at the repository root with these two lines.

```dotenv
LLM_PROVIDER=fixture
DATABASE_PATH=./data/review.sqlite
```

Run `npm ci` and `npm run dev`, then open [the inbox](http://localhost:5173). Each result shows **Recorded response**. These are validated outputs from Groq for the fictional seed emails. Both agents run through the ordinary pipeline with recorded responses. Unmatched messages remain unassessed. For new messages, choose a live provider below and restart with a separate database path.

For a quick walkthrough, select **Medium risk** and open invoice **NS-4471**. Compare the payment change in the original attachment with the extracted account and relationship evidence. Then select **Low risk** and open invoice **NS-4188**. The reviewer makes this comparison manually. Each assessment covers one email.

Select a summary card again or use **Clear filter** to see all messages. Counts cover the full mailbox. **Without assessment** includes failed analyses. On phones, use **Inbox** to return to the filtered list.

## Run locally

Use Node.js 24 with npm. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [the inbox](http://localhost:5173). Vite proxies requests to [the API](http://localhost:3001/api/health). The default SQLite file is `data/mail-risk.sqlite`. With no key, the inbox and uploads work and messages show **Not assessed**. This means the system has no risk verdict.

### Choose a model before startup

Copy `.env.example` to `.env` in the repository root if you do not have one. Keep credentials out of Git. Restart after changes.

| Mode | Settings and behavior |
| --- | --- |
| Groq | Set `LLM_PROVIDER=groq` and `LLM_API_KEY` to a free-tier key. The default model is `openai/gpt-oss-20b`. Change `LLM_MODEL` if your account offers a different compatible model. |
| Local | Run Ollama locally and set `LLM_PROVIDER=ollama` and `LLM_MODEL` to an installed chat model with JSON support. The default API base is `http://localhost:11434/v1`. |
| Disabled | Set `LLM_PROVIDER=off` to skip model calls. |
| Recorded responses | `LLM_PROVIDER=fixture` requires matching recordings in `data/llm_fixtures.json`. Recordings for both stages of all ten sample messages are included. Missing entries stay unassessed. |

The live provider receives message and attachment text for extraction, then the structured extraction for assessment. Use sample data only. On a fresh database, the ten seed messages normally require twenty model calls. Model availability and rate limits vary. If you first ran without a key, restart with the key and use **Retry analysis** on an unassessed message. To try a fresh mailbox without deleting previous results, set `DATABASE_PATH` to a new file under `./data/`.

### Recover from a Groq rate limit

If an email reports `llm_rate_limited`, check the retry time in the message details. Wait until that time before restarting. The worker shares a cooldown across both agents and all queued messages, and restarting clears that in-memory timer.

1. Stop the development server with Ctrl+C. Keep the current SQLite database.
2. Run `npm run retry:limited` from the repository root. It prints each sample ID, status, failure stage and error code. It queues only failed Groq sample messages with `llm_rate_limited`. Completed results, user-added messages and other failures stay untouched.
3. Run `npm run dev` to process the queue. Both stages run again for each requeued message, even if extraction succeeded earlier.
4. Open the inbox. When **In progress** reaches zero, check [the mailbox API](http://localhost:3001/api/mails) for each affected message's `status`. A successful run shows `completed` and a risk level. For a remaining failure, open the email to check the stage and reason before retrying.

The command makes no model calls. Its count tells you how many messages went back into the queue. Running it again before restarting should requeue zero. At the default 15-second interval, eight messages need roughly four minutes for sixteen calls, with extra time for any retries or provider delays. See [rate control](ARCHITECTURE.md#single-worker-rate-control) for configuration and tradeoffs.

### Re-analyze one email

Open a completed message, select **Re-analyze** and confirm. The current provider processes the message and its attachment text again, which can consume API quota. Only that message moves to **In progress**. Its detail panel shows the previous result while the worker runs both agents. A successful run replaces the assessment. If the new analysis fails, the previous result remains visible with an error notice. The app keeps no permanent version history.

### When an assessment fails

Open the message and check the stage and reason. If **Assessment** failed, you can still compare Agent A’s extracted facts with the original message. **Not assessed** means the reviewer has no verdict. **No risk found** means a completed assessment returned the level `none`.

With Groq and `openai/gpt-oss-20b`, Agent B requests a [strict JSON schema](ARCHITECTURE.md#json-generation-and-validation). This constrains the format of the response. A reviewer still needs to verify the reasoning against the source email.

For a response that fails JSON validation, the worker can retry just the failed stage once. **Retry analysis** starts a new run for that message, including extraction. Use it after correcting the cause. The rate-limit command skips these errors. See the [two-invoice investigation](PROCESS.md#invoice-assessment-investigation-2026-12-30) for the observed behavior and test results.

## How it works

- React and TypeScript use custom hooks for inbox and detail requests. Plain CSS with shared design tokens keeps the two layouts consistent without a UI framework.
- Express normalizes inputs into one mail format. A transaction inserts both the message and its queued run. The server responds with HTTP 202. The inbox polls every two seconds while work is active.
- A single worker reads queued messages from SQLite. Agent A extracts facts from untrusted email text. The worker validates and saves them before Agent B assesses risk and builds a message-level graph. Zod checks the API and model outputs, including relationship endpoints.
- A stage gets one retry for a transient error or invalid output. Each model request has a 30-second timeout. Restarting requeues interrupted work. Completed assessments are protected against accidental retries.
- The storage interface keeps SQL out of the API and agents. A local database and serial worker simplify setup for this mailbox size. Multiple worker processes would require coordinated job claims.

## Verification and limitations

```sh
npm test
npm run build
```

The build type-checks all workspaces and bundles the web app. Tests use controlled model responses. See [PROCESS.md](PROCESS.md) for the agent handoffs, time accounting and which checks ran. [ARCHITECTURE.md](ARCHITECTURE.md) covers the design decisions.

This is a local review tool. Human reviewers should check evidence before acting. It has no authentication, OCR or cross-mail graph. With more time, I would evaluate extraction accuracy against labelled examples, address dependency advisories, and add a cross-mail graph with conservative identity matching.
