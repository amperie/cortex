CREATE TABLE drive_oauth_app (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  client_id text NOT NULL, secret text NOT NULL, callback text NOT NULL
);
CREATE TABLE drive_connections (
  account text PRIMARY KEY, folder text NOT NULL, title text NOT NULL,
  shared_drive text, credential text, due timestamptz NOT NULL DEFAULT now(),
  checked timestamptz, summary jsonb
);
CREATE INDEX drive_connections_due ON drive_connections(due) WHERE credential IS NOT NULL;
