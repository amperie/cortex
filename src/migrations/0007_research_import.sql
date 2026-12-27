CREATE TABLE research_import_profiles (
  account text, project text, mode text NOT NULL CHECK (mode IN ('full','research')),
  PRIMARY KEY(account,project)
);
INSERT INTO research_import_profiles
SELECT DISTINCT account,project,'research' FROM chats WHERE account='codex-w11' AND project_name='NURESA';

CREATE TABLE chat_research_digests (
  account text,id text,points jsonb NOT NULL,PRIMARY KEY(account,id),
  FOREIGN KEY(account,id) REFERENCES chats ON DELETE CASCADE
);
-- Store the identity and reason of a skipped message, never its body.
CREATE TABLE research_import_skips (
  account text,id text,turn text,reason text NOT NULL,PRIMARY KEY(account,id,turn),
  FOREIGN KEY(account,id) REFERENCES chats ON DELETE CASCADE
);
