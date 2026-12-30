-- Prefer an authored date in a Markdown front matter block over folder arrival.
CREATE FUNCTION cortex_note_date(body text) RETURNS TABLE(value text,basis text)
LANGUAGE sql STABLE STRICT AS $$
  WITH header AS (
    SELECT substring(replace(ltrim(left(body,16384),chr(65279)),E'\r\n',E'\n')
      FROM E'^---[ \t]*\n(.*?)\n---(?:\n|$)') AS block
  ), fields AS (
    SELECT lower(trim(split_part(line,':',1))) AS name,
      btrim(substring(line FROM position(':' IN line)+1),concat(' "',chr(39),chr(9))) AS raw
    FROM header CROSS JOIN LATERAL regexp_split_to_table(block,E'\n') line
    WHERE line ~* '^(updated|published|date|created):'
  )
  SELECT raw,CASE name WHEN 'published' THEN 'publication' WHEN 'updated' THEN 'document_revision' ELSE 'source_date' END
  FROM fields WHERE cortex_source_time(raw) IS NOT NULL
  ORDER BY array_position(ARRAY['updated','published','date','created'],name) LIMIT 1
$$;
UPDATE documents d SET (content_date,date_basis)=(SELECT value,basis FROM cortex_note_date(d.pages->>0))
WHERE kind='markdown' AND content_date IS NULL AND EXISTS(SELECT FROM cortex_note_date(d.pages->>0));
CREATE FUNCTION cortex_stamp_note() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT value,basis INTO NEW.content_date,NEW.date_basis FROM cortex_note_date(NEW.pages->>0);
  RETURN NEW;
END $$;
CREATE TRIGGER markdown_source_time BEFORE INSERT OR UPDATE OF pages ON documents
FOR EACH ROW WHEN (NEW.kind='markdown') EXECUTE FUNCTION cortex_stamp_note();
