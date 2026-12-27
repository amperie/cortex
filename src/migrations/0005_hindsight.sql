-- Enroll specific conversations; a newly imported project member needs its own grant.
CREATE TABLE hindsight_chats (
  account text, id text, PRIMARY KEY(account,id),
  FOREIGN KEY(account,id) REFERENCES chats ON DELETE CASCADE
);
-- Keep projection receipts after source deletion so the remote copy can be purged.
CREATE TABLE hindsight_documents (document_id text PRIMARY KEY, ready boolean NOT NULL DEFAULT false);
CREATE VIEW hindsight_message_sources AS
 SELECT t.account,t.id,t.turn,t.role,t.body,t.position,c.title,
 encode(sha256(convert_to(jsonb_build_array(t.account,t.id,t.turn,t.role,t.body)::text,'UTF8')),'hex') AS document_id
 FROM hindsight_chats h JOIN chats c USING(account,id) JOIN turns t USING(account,id)
 WHERE NOT c.erased AND c.project_name='NURESA' AND h.account='codex-w11';
