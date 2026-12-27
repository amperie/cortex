CREATE TABLE llm_gpu_control (
  gpu_uuid text PRIMARY KEY, desired_enabled boolean NOT NULL DEFAULT false,
  generation bigint NOT NULL DEFAULT 0 CHECK (generation >= 0),
  UNIQUE (gpu_uuid,generation,desired_enabled)
);
-- Release/re-enable transactions delete the prior lease before advancing generation.
CREATE TABLE llm_gpu_leases (
  gpu_uuid text PRIMARY KEY, generation bigint NOT NULL, holder uuid NOT NULL,
  expires_at timestamptz NOT NULL, enabled boolean NOT NULL DEFAULT true CHECK(enabled),
  FOREIGN KEY (gpu_uuid,generation,enabled) REFERENCES llm_gpu_control(gpu_uuid,generation,desired_enabled)
);
CREATE TABLE llm_route_overrides (
  workspace text NOT NULL, task text NOT NULL, revision bigint NOT NULL CHECK(revision > 0),
  routes text[] NOT NULL CHECK(cardinality(routes)>0), actor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace,task,revision)
);
CREATE TABLE llm_job_attempts (
  workspace text NOT NULL, job_id text NOT NULL, attempt integer NOT NULL CHECK(attempt > 0),
  task text NOT NULL, route text NOT NULL, model text NOT NULL, config_revision text NOT NULL,
  status text NOT NULL CHECK(status IN ('started','completed','failed','interrupted')),
  started_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace,job_id,attempt)
);
CREATE UNIQUE INDEX llm_one_completed_job ON llm_job_attempts(workspace,job_id) WHERE status='completed';
