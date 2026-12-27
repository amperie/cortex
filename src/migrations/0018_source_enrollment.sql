CREATE TABLE source_enrollment (
  account text NOT NULL, project text NOT NULL, connector_config_hash text NOT NULL,
  PRIMARY KEY(account,project)
);
ALTER TABLE source_enrollment ENABLE ROW LEVEL SECURITY;
ALTER TABLE source_enrollment FORCE ROW LEVEL SECURITY;
CREATE POLICY source_scope ON source_enrollment USING
  (account=current_setting('cortex.account',true) AND project=current_setting('cortex.project',true));
