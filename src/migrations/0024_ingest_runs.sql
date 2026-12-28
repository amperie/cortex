CREATE TABLE ingest_runs (
  name text PRIMARY KEY CHECK(name ~ '^ingest_[a-z0-9_]{1,56}$'),
  release text NOT NULL, started timestamptz NOT NULL DEFAULT now(), finished timestamptz,
  status text NOT NULL CHECK(status IN ('loading','ready','failed')),
  corpus_hash text NOT NULL, account text NOT NULL, writer_hash text
);
