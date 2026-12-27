ALTER TABLE llm_job_attempts
  ADD COLUMN input_key text,
  ADD COLUMN reason text,
  ADD COLUMN finished_at timestamptz,
  ADD COLUMN usage_tokens jsonb,
  ADD COLUMN reserved_usd numeric NOT NULL DEFAULT 0 CHECK (reserved_usd >= 0);
CREATE TABLE llm_daily_reservations (
  workspace text NOT NULL, task text NOT NULL, day date NOT NULL,
  usd numeric NOT NULL CHECK (usd >= 0), PRIMARY KEY(workspace,task,day)
);
