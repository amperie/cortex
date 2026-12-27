CREATE TABLE import_decisions (
  account text NOT NULL,id text NOT NULL,turn text NOT NULL,job_key text NOT NULL,
  decision jsonb NOT NULL, PRIMARY KEY(account,id,turn,job_key),
  FOREIGN KEY(account,id) REFERENCES chats ON DELETE CASCADE
);
