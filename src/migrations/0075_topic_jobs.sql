CREATE TABLE topic_vectors (
  workspace_key text NOT NULL, input_key text NOT NULL, embedding double precision[] NOT NULL CHECK(cardinality(embedding)=384),
  PRIMARY KEY(workspace_key,input_key)
);
CREATE TABLE topic_jobs (
  scope_key text PRIMARY KEY REFERENCES topic_discoveries ON DELETE CASCADE,
  generation uuid NOT NULL, request jsonb NOT NULL, remaining text[] NOT NULL,
  failed integer NOT NULL DEFAULT 0, attempts integer NOT NULL DEFAULT 0,
  due timestamptz NOT NULL DEFAULT now(), lease uuid
);
CREATE INDEX topic_jobs_due ON topic_jobs(due) WHERE cardinality(remaining)>0;
