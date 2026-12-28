-- Generated-file placeholders preserve attachment ownership but have no source passage.
UPDATE chat_research_digests d SET knowledge_groups=(
  SELECT coalesce(jsonb_agg(g ORDER BY n),'[]'::jsonb)
  FROM jsonb_array_elements(d.knowledge_groups) WITH ORDINALITY AS groups(g,n)
  WHERE NOT EXISTS(SELECT FROM jsonb_array_elements(g->'citations') c JOIN turns t
    ON t.account=d.account AND t.id=d.id AND t.turn=c->>'turn'
    WHERE t.body='[Generated file]' AND t.source_hash IS NOT NULL))
WHERE EXISTS(SELECT FROM turns t WHERE t.account=d.account AND t.id=d.id
  AND t.body='[Generated file]' AND t.source_hash IS NOT NULL) AND d.knowledge_groups IS NOT NULL;

DELETE FROM passage_sections s USING turns t WHERE s.current AND s.kind='chat'
  AND (s.account,s.record,s.part)=(t.account,t.id,t.turn) AND t.body='[Generated file]' AND t.source_hash IS NOT NULL;

CREATE OR REPLACE FUNCTION cortex_index_turn() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    DELETE FROM passage_sections WHERE account=OLD.account AND kind='chat' AND record=OLD.id AND part=OLD.turn;
  ELSE
    PERFORM cortex_index_section(NEW.account,'chat',NEW.id,NEW.turn,
      CASE WHEN NEW.body='[Generated file]' AND NEW.source_hash IS NOT NULL THEN NULL ELSE NEW.body END,
      CASE WHEN OLD.body='[Generated file]' AND OLD.source_hash IS NOT NULL THEN NULL ELSE OLD.body END);
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE VIEW hindsight_message_sources AS
 SELECT t.account,t.id,t.turn,t.role,t.body,t.position,c.title,
 encode(sha256(convert_to(jsonb_build_array(t.account,t.id,t.turn,t.role,t.body)::text,'UTF8')),'hex') AS document_id
 FROM hindsight_chats h JOIN chats c USING(account,id) JOIN turns t USING(account,id)
 WHERE NOT c.erased AND c.project_name='NURESA' AND h.account='codex-w11' AND t.body ~ '[^[:space:]]'
 AND NOT (t.body='[Generated file]' AND t.source_hash IS NOT NULL);
