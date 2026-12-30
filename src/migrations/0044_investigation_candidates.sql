CREATE TABLE investigation_candidates (
  handle uuid PRIMARY KEY, account text NOT NULL, project text NOT NULL, source text NOT NULL,
  identifier text NOT NULL, entry jsonb NOT NULL, expires timestamptz NOT NULL,
  UNIQUE(account,project,source,identifier)
);
CREATE INDEX investigation_candidates_expire ON investigation_candidates(expires);
