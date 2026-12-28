CREATE TABLE google_drive_cursor (
  account text PRIMARY KEY, enrollment jsonb NOT NULL, page_token text NOT NULL,
  reconciled_at timestamptz NOT NULL
);
CREATE INDEX google_drive_api_docs ON documents(account,id) WHERE drive->>'source'='drive-api';
