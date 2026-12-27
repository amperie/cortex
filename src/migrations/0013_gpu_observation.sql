CREATE TABLE llm_gpu_observation (
  gpu_uuid text PRIMARY KEY REFERENCES llm_gpu_control,
  generation bigint NOT NULL, status text NOT NULL, model text NOT NULL,
  revision text NOT NULL, owned_mib integer NOT NULL, other_mib integer NOT NULL,
  active integer NOT NULL, seen timestamptz NOT NULL DEFAULT now()
);
