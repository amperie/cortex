CREATE TABLE live_ingest_gate (
  id boolean PRIMARY KEY CHECK (id),
  phase text NOT NULL CHECK (phase IN ('active','resetting','paused'))
);
INSERT INTO live_ingest_gate VALUES (true,'active');

-- Enforce the pause for direct database importers as well as HTTP workers.
CREATE FUNCTION cortex_require_active_ingest() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF (SELECT phase FROM public.live_ingest_gate WHERE id FOR SHARE) <> 'active' THEN
    RAISE EXCEPTION 'Live ingest is paused';
  END IF;
  RETURN NULL;
END $$;
DO $$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['chats','turns','documents','file_objects','attachment_blobs',
    'source_records','source_versions','source_changes','source_coverage','markdown_scans',
    'markdown_staging','google_drive_cursor','archive_passages','passage_sections'] LOOP
    EXECUTE format('CREATE TRIGGER require_active_ingest BEFORE INSERT OR UPDATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION cortex_require_active_ingest()',tab);
  END LOOP;
END $$;
