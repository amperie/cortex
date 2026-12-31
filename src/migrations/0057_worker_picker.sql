CREATE TABLE worker_chat_libraries (
  device text NOT NULL, account text NOT NULL, chats jsonb NOT NULL,
  seen timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(device,account)
);
CREATE TABLE worker_chat_requests (
  id uuid PRIMARY KEY, request_id uuid NOT NULL, device text NOT NULL, account text NOT NULL, database_name text NOT NULL,
  chat_ids jsonb NOT NULL, writer_key text NOT NULL, outcome text,
  created timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE watched_folders DROP CONSTRAINT watched_folders_kind_check,
  ADD CHECK(kind IN ('markdown','files','claude-export','chatgpt-export'));
