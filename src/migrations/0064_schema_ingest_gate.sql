CREATE OR REPLACE FUNCTION cortex_require_active_ingest() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE active boolean;
BEGIN
  EXECUTE format('SELECT phase = ''active'' FROM %I.live_ingest_gate WHERE id FOR SHARE',TG_TABLE_SCHEMA) INTO active;
  IF active IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Live ingest is paused';
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION cortex_require_active_ingest() FROM PUBLIC;
