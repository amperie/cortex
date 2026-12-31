CREATE TABLE github_connections(
  account text PRIMARY KEY, client_id text NOT NULL, login text NOT NULL, credential text NOT NULL,
  repositories jsonb NOT NULL DEFAULT '[]', checked timestamptz NOT NULL DEFAULT now()
);
