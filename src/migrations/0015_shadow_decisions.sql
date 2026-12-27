CREATE TABLE shadow_decisions (
  account text, id text, turn text, source_version text, decision jsonb NOT NULL,
  PRIMARY KEY(account,id,turn,source_version),
  FOREIGN KEY(account,id,turn) REFERENCES turns ON DELETE CASCADE
);
