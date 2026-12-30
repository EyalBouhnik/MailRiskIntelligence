-- FROZEN CONTRACT - architect-owned. Do not edit without coordination.
--
-- Mail Risk Intelligence storage schema (node:sqlite, built into Node >= 22.5).
--
-- Design notes:
--  * One processing_runs row per mail (1:1). A retry overwrites it in place inside
--    a single transaction; there is no run history by design.
--  * extraction_json / risk_json hold the validated agent payloads verbatim, so the
--    exact assessed object is reproducible. entities/relationships are ALSO
--    normalised into real tables because the graph and cross-mail aggregation need
--    to query them - the JSON is the record, the tables are the index.
--  * relationships reference entities.id, never an agent-supplied local id, so a
--    persisted edge can never dangle.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS mails (
  id             TEXT PRIMARY KEY,
  source         TEXT NOT NULL CHECK (source IN ('seed', 'paste', 'upload')),
  sender         TEXT,
  recipients_json TEXT NOT NULL DEFAULT '[]',
  sent_at        TEXT,
  subject        TEXT,
  body           TEXT NOT NULL,
  attachments_json TEXT NOT NULL DEFAULT '[]',
  received_at    TEXT NOT NULL,
  truncated      INTEGER NOT NULL DEFAULT 0 CHECK (truncated IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_mails_sent_at ON mails (sent_at DESC);

CREATE TABLE IF NOT EXISTS processing_runs (
  mail_id          TEXT PRIMARY KEY REFERENCES mails (id) ON DELETE CASCADE,
  status           TEXT NOT NULL CHECK (
                     status IN ('queued', 'extracting', 'assessing',
                                'completed', 'failed', 'unassessed')),
  attempts         INTEGER NOT NULL DEFAULT 0,

  -- Validated Agent A output. Preserved even when Agent B fails.
  extraction_json  TEXT,
  -- Validated Agent B output. NULL unless status = 'completed'.
  risk_json        TEXT,
  -- Denormalised for cheap inbox listing. NULL unless status = 'completed'.
  risk_level       TEXT CHECK (risk_level IN ('none', 'low', 'medium', 'high')),

  error_stage      TEXT CHECK (
                     error_stage IN ('ingestion', 'extraction', 'assessment', 'persistence')),
  error_code       TEXT,
  error_message    TEXT,
  error_retryable  INTEGER CHECK (error_retryable IN (0, 1)),

  -- Provenance. mode='fixture' must be surfaced in the UI.
  mode             TEXT CHECK (mode IN ('llm', 'fixture', 'unavailable')),
  provider         TEXT,
  model            TEXT,
  prompt_version   TEXT,
  contract_version TEXT,

  started_at       TEXT,
  finished_at      TEXT
);

CREATE INDEX IF NOT EXISTS idx_runs_status ON processing_runs (status);

-- One temporary snapshot per active re-analysis, removed on success or rollback.
CREATE TABLE IF NOT EXISTS reanalysis_snapshots (
  mail_id TEXT PRIMARY KEY REFERENCES mails(id) ON DELETE CASCADE,
  run_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entities (
  id               TEXT PRIMARY KEY,
  mail_id          TEXT NOT NULL REFERENCES mails (id) ON DELETE CASCADE,
  local_id         TEXT NOT NULL,
  type             TEXT NOT NULL CHECK (
                     type IN ('person', 'organization', 'amount', 'account', 'location')),
  label            TEXT NOT NULL,
  normalized_value TEXT,
  -- NULL means "never aggregate across mails". See CANONICAL KEY RULES in
  -- docs/CONTRACT_FREEZE.md. Partial account numbers always produce NULL.
  canonical_key    TEXT,
  evidence         TEXT,
  UNIQUE (mail_id, local_id)
);

CREATE INDEX IF NOT EXISTS idx_entities_mail ON entities (mail_id);
CREATE INDEX IF NOT EXISTS idx_entities_canonical ON entities (canonical_key)
  WHERE canonical_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS relationships (
  id               TEXT PRIMARY KEY,
  mail_id          TEXT NOT NULL REFERENCES mails (id) ON DELETE CASCADE,
  source_entity_id TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
  target_entity_id TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
  type             TEXT NOT NULL,
  evidence         TEXT,
  CHECK (source_entity_id <> target_entity_id)
);

CREATE INDEX IF NOT EXISTS idx_relationships_mail ON relationships (mail_id);
CREATE INDEX IF NOT EXISTS idx_relationships_source ON relationships (source_entity_id);
CREATE INDEX IF NOT EXISTS idx_relationships_target ON relationships (target_entity_id);
