-- Live-only reference index. Bodies are resolved with the current producer grant.
CREATE TABLE publication_feeds (
  account text NOT NULL, project text NOT NULL, binding text NOT NULL,
  generation text NOT NULL, policy bigint NOT NULL, checkpoint text NOT NULL,
  watermark bigint NOT NULL, checked timestamptz NOT NULL, inventory timestamptz,
  PRIMARY KEY(account,project,binding)
);
CREATE TABLE publication_refs (
  account text NOT NULL, project text NOT NULL, binding text NOT NULL,
  kind text NOT NULL, native_id text NOT NULL, revision bigint NOT NULL,
  status text NOT NULL, terms tsvector NOT NULL, links jsonb NOT NULL,
  digest text NOT NULL,
  PRIMARY KEY(account,project,binding,kind,native_id),
  UNIQUE(account,project,binding,revision),
  FOREIGN KEY(account,project,binding) REFERENCES publication_feeds ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX publication_search ON publication_refs USING gin(terms);
CREATE INDEX publication_links ON publication_refs USING gin(links);
DO $$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['publication_feeds','publication_refs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('CREATE POLICY publication_scope ON %I USING
      (account=current_setting(''cortex.account'',true) AND project=current_setting(''cortex.project'',true))',tab);
    EXECUTE format('CREATE TRIGGER require_active_ingest BEFORE INSERT OR UPDATE ON %I
      FOR EACH STATEMENT EXECUTE FUNCTION cortex_require_active_ingest()',tab);
  END LOOP;
END $$;
