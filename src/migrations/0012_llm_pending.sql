CREATE TABLE llm_pending_jobs (
  workspace text NOT NULL, job_id text NOT NULL, input_key text NOT NULL,
  task text NOT NULL, reason text NOT NULL, retry_at timestamptz NOT NULL,
  PRIMARY KEY(workspace,job_id)
);
