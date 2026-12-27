CREATE TABLE source_records (
  account text NOT NULL, project text NOT NULL, source text NOT NULL, native_id text NOT NULL,
  current_version bigint, visible boolean NOT NULL DEFAULT true,
  PRIMARY KEY(account,project,source,native_id)
);
CREATE TABLE source_versions (
  version bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account text NOT NULL, project text NOT NULL, source text NOT NULL, native_id text NOT NULL,
  content_hash text NOT NULL, payload jsonb NOT NULL, observed timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account,project,source,native_id,content_hash),
  FOREIGN KEY(account,project,source,native_id) REFERENCES source_records ON DELETE CASCADE
);
CREATE TABLE source_changes (
  change_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, account text NOT NULL, project text NOT NULL,
  version bigint NOT NULL REFERENCES source_versions ON DELETE CASCADE,
  withdrawn boolean NOT NULL DEFAULT false, observed timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX source_changes_history ON source_changes(version,observed);
CREATE TABLE source_coverage (
  account text NOT NULL, project text NOT NULL, source text NOT NULL,
  cutoff timestamptz NOT NULL, records integer NOT NULL, PRIMARY KEY(account,project,source)
);
DO $migration$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['source_records','source_versions','source_changes','source_coverage'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('CREATE POLICY source_scope ON %I USING
      (account=current_setting(''cortex.account'',true) AND project=current_setting(''cortex.project'',true))',tab);
  END LOOP;
END $migration$;
