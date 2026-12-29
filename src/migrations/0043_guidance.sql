CREATE TABLE guidance_revisions (
  account text NOT NULL,
  id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  entry jsonb NOT NULL,
  created timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account, id, revision)
);
