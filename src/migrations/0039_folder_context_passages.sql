-- Keep folder context independently citable without changing original page offsets.
CREATE FUNCTION cortex_index_folder_context() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item record;
BEGIN
  IF TG_OP='DELETE' THEN
    DELETE FROM passage_sections WHERE (account,kind,record)=(OLD.account,'folder-context',OLD.id);
    RETURN NULL;
  END IF;
  IF OLD.folder_source->'metadata' IS NOT DISTINCT FROM NEW.folder_source->'metadata' THEN RETURN NULL; END IF;
  FOR item IN
    SELECT coalesce(o.path,n.path) AS path,o.body AS prior,n.body AS body
    FROM jsonb_to_recordset(OLD.folder_source->'metadata') o(path text,body text)
    FULL JOIN jsonb_to_recordset(NEW.folder_source->'metadata') n(path text,body text) USING(path)
    WHERE o.body IS DISTINCT FROM n.body
  LOOP
    -- A Drive descriptor can leave scope or lose read permission independently of the note.
    IF NEW.kind='google-drive' THEN
      DELETE FROM passage_sections WHERE (account,kind,record,part)=(NEW.account,'folder-context',NEW.id,item.path);
    END IF;
    PERFORM cortex_index_section(NEW.account,'folder-context',NEW.id,item.path,item.body,item.prior);
  END LOOP;
  RETURN NULL;
END $$;
CREATE TRIGGER index_folder_context AFTER INSERT OR UPDATE OF folder_source OR DELETE ON documents
FOR EACH ROW EXECUTE FUNCTION cortex_index_folder_context();

SELECT cortex_index_section(d.account,'folder-context',d.id,m.path,m.body,NULL)
FROM documents d CROSS JOIN LATERAL jsonb_to_recordset(d.folder_source->'metadata') m(path text,body text);

ALTER VIEW hydrated_passages RENAME TO hydrated_source_passages;
CREATE VIEW hydrated_passages AS
SELECT * FROM hydrated_source_passages
UNION ALL
SELECT s.account,s.kind,s.record,s.part,s.current,p.passage,p.first_char,p.char_count,p.words,
  coalesce(d.folder_source->>'project','Unassigned') AS project,
  substr(coalesce(s.archived_body,m.body),p.first_char+1,p.char_count) AS excerpt
FROM passage_sections s JOIN archive_passages p USING(section)
JOIN documents d ON (d.account,d.id)=(s.account,s.record)
LEFT JOIN LATERAL jsonb_to_recordset(d.folder_source->'metadata') m(path text,body text) ON m.path=s.part
WHERE s.kind='folder-context';
