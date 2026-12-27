CREATE OR REPLACE VIEW hindsight_message_sources AS
 SELECT t.account,t.id,t.turn,t.role,t.body,t.position,c.title,
 encode(sha256(convert_to(jsonb_build_array(t.account,t.id,t.turn,t.role,t.body)::text,'UTF8')),'hex') AS document_id
 FROM hindsight_chats h JOIN chats c USING(account,id) JOIN turns t USING(account,id)
 WHERE NOT c.erased AND c.project_name='NURESA' AND h.account='codex-w11' AND t.body ~ '[^[:space:]]';
