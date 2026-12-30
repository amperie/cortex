CREATE TABLE llm_task_routing (
  task text PRIMARY KEY,
  local_enabled boolean NOT NULL,
  remote_enabled boolean NOT NULL,
  fallback text,
  revision integer NOT NULL CHECK (revision > 0)
);
