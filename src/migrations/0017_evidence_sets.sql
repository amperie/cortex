CREATE INDEX source_version_search ON source_versions USING gin
  (to_tsvector('simple',coalesce(payload->>'title','')||' '||native_id));
CREATE INDEX source_state_reference ON source_versions(account,project,(payload->>'run_reference')) WHERE source='mongo-states';
CREATE TABLE evidence_sets (
  id uuid PRIMARY KEY, account text NOT NULL, project text NOT NULL,
  created timestamptz NOT NULL DEFAULT now(), filters jsonb NOT NULL
);
CREATE TABLE evidence_set_members (
  id uuid REFERENCES evidence_sets ON DELETE CASCADE, version bigint REFERENCES source_versions ON DELETE CASCADE,
  PRIMARY KEY(id,version)
);
CREATE TABLE evidence_questions (
  id uuid PRIMARY KEY, selection uuid NOT NULL REFERENCES evidence_sets ON DELETE CASCADE,
  question text NOT NULL,created timestamptz NOT NULL DEFAULT now(),state text NOT NULL DEFAULT 'queued',
  result jsonb, finished timestamptz
);
