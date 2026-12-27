-- Current text lives in the source row. Save the old text only when it is replaced.
CREATE TABLE passage_sections (
  section bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, account text NOT NULL, kind text NOT NULL,
  record text NOT NULL, part text NOT NULL, archived_body text, current boolean NOT NULL DEFAULT true,
  observed timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX passage_current ON passage_sections(account,kind,record,part) WHERE current;
CREATE INDEX passage_source ON passage_sections(account,kind,record,part);
CREATE TABLE archive_passages (
  passage bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  section bigint NOT NULL REFERENCES passage_sections ON DELETE CASCADE,
  first_char integer NOT NULL, char_count integer NOT NULL, words tsvector NOT NULL
);
CREATE INDEX archive_passage_section ON archive_passages(section);
CREATE INDEX archive_passage_words ON archive_passages USING gin(words);

CREATE FUNCTION cortex_index_section(a text,k text,r text,p text,new_body text,old_body text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE s bigint;
BEGIN
  IF new_body IS NOT DISTINCT FROM old_body THEN RETURN; END IF;
  UPDATE passage_sections SET current=false,archived_body=old_body
    WHERE account=a AND kind=k AND record=r AND part=p AND current;
  IF new_body IS NULL THEN RETURN; END IF;
  INSERT INTO passage_sections(account,kind,record,part) VALUES(a,k,r,p) RETURNING section INTO s;
  INSERT INTO archive_passages(section,first_char,char_count,words)
    SELECT s,pos,least(1000,char_length(new_body)-pos),to_tsvector('simple',substr(new_body,pos+1,1000))
    FROM generate_series(0,char_length(new_body)-1,1000) pos;
END $$;
CREATE FUNCTION cortex_index_turn() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    DELETE FROM passage_sections WHERE account=OLD.account AND kind='chat' AND record=OLD.id AND part=OLD.turn;
  ELSE
    PERFORM cortex_index_section(NEW.account,'chat',NEW.id,NEW.turn,NEW.body,OLD.body);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER index_turn AFTER INSERT OR UPDATE OF body OR DELETE ON turns FOR EACH ROW EXECUTE FUNCTION cortex_index_turn();
CREATE FUNCTION cortex_index_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i integer;
BEGIN
  IF TG_OP='DELETE' THEN
    DELETE FROM passage_sections WHERE account=OLD.account AND kind='document' AND record=OLD.id;
  ELSE
    FOR i IN 0..greatest(jsonb_array_length(NEW.pages),coalesce(jsonb_array_length(OLD.pages),0))-1 LOOP
      PERFORM cortex_index_section(NEW.account,'document',NEW.id,(i+1)::text,NEW.pages->>i,OLD.pages->>i);
    END LOOP;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER index_document AFTER INSERT OR UPDATE OF pages OR DELETE ON documents FOR EACH ROW EXECUTE FUNCTION cortex_index_document();
SELECT cortex_index_section(account,'chat',id,turn,body,NULL) FROM turns;
SELECT cortex_index_section(account,'document',id,n::text,page,NULL) FROM documents,
  LATERAL jsonb_array_elements_text(pages) WITH ORDINALITY AS p(page,n);
CREATE VIEW hydrated_passages AS
SELECT s.account,s.kind,s.record,s.part,s.current,p.passage,p.first_char,p.char_count,p.words,
  CASE WHEN s.kind='chat' THEN c.project ELSE 'Unassigned' END AS project,
  substr(coalesce(s.archived_body,t.body,d.pages->>(CASE WHEN s.kind='document' THEN s.part::int-1 END)),p.first_char+1,p.char_count) AS excerpt
FROM archive_passages p JOIN passage_sections s USING(section)
LEFT JOIN chats c ON s.kind='chat' AND (c.account,c.id)=(s.account,s.record)
LEFT JOIN projects pr ON (pr.account,pr.project)=(c.account,c.project)
LEFT JOIN turns t ON (t.account,t.id,t.turn)=(c.account,c.id,s.part)
LEFT JOIN documents d ON s.kind='document' AND (d.account,d.id)=(s.account,s.record)
WHERE d.id IS NOT NULL OR (t.turn IS NOT NULL AND NOT c.erased AND coalesce(pr.choice,'')<>'skip' AND coalesce(c.choice,'')<>'skip'
  AND (c.choice='include' OR pr.choice='include'));
