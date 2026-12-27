-- Hindsight 1.4.1, PostgreSQL. Apply in a maintenance window on the Hindsight database.
-- Preserve the vendor index name and all non-null foreign-key lookups.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $$
DECLARE definition text;
BEGIN
  SELECT pg_get_indexdef('public.idx_memory_links_entity'::regclass) INTO definition;
  IF definition='CREATE INDEX idx_memory_links_entity ON public.memory_links USING btree (entity_id)' THEN
    CREATE INDEX cortex_entity_nonnull ON public.memory_links(entity_id) WHERE entity_id IS NOT NULL;
    DROP INDEX public.idx_memory_links_entity;
    ALTER INDEX public.cortex_entity_nonnull RENAME TO idx_memory_links_entity;
  ELSIF definition<>'CREATE INDEX idx_memory_links_entity ON public.memory_links USING btree (entity_id) WHERE (entity_id IS NOT NULL)' THEN
    RAISE EXCEPTION 'Unexpected Hindsight entity index definition: %',definition;
  END IF;
END $$;
COMMIT;
