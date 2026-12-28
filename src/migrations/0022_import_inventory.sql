ALTER TABLE chats ADD COLUMN replay_generation bigint NOT NULL DEFAULT 0;
ALTER TABLE chats ADD COLUMN replay_pending boolean NOT NULL DEFAULT false;
ALTER TABLE chats ADD COLUMN feed_kind text;
ALTER TABLE turns ADD COLUMN source_hash bytea;
ALTER TABLE documents ADD COLUMN import_enabled boolean NOT NULL DEFAULT true;
CREATE TABLE source_import_settings (
  account text NOT NULL, project text NOT NULL, source text NOT NULL,
  enabled boolean NOT NULL DEFAULT true, replay_requested timestamptz, label text,
  PRIMARY KEY(account,project,source),
  FOREIGN KEY(account,project) REFERENCES source_enrollment(account,project) ON DELETE CASCADE
);
INSERT INTO source_import_settings(account,project,source)
SELECT account,project,source FROM source_enrollment CROSS JOIN
  unnest(ARRAY['mlflow-runs','mlflow-metrics','mongo-states']) AS source;
