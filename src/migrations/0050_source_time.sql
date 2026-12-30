-- Source dates without an offset retain calendar precision. Instants use UTC.
CREATE FUNCTION cortex_source_time(value text) RETURNS timestamptz
LANGUAGE plpgsql STABLE STRICT SET timezone='UTC' AS $$
BEGIN
  IF value ~ '^\d{4}$' THEN RETURN (value||'-01-01')::date; END IF;
  IF value ~ '^\d{4}-\d\d$' THEN RETURN (value||'-01')::date; END IF;
  IF value ~ '^\d{4}-\d\d-\d\d$' OR
     value ~ '^\d{4}-\d\d-\d\d[T ]\d\d:\d\d.*(Z|[+-]\d\d:\d\d)$' THEN RETURN value::timestamptz; END IF;
  RETURN NULL;
EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN RETURN NULL;
END $$;

ALTER TABLE turns ADD COLUMN folder_created timestamptz, ADD COLUMN message_created timestamptz;
ALTER TABLE documents ADD COLUMN content_date text CHECK(content_date IS NULL OR cortex_source_time(content_date) IS NOT NULL),
  ADD COLUMN date_basis text, ADD COLUMN first_seen timestamptz;
UPDATE documents d SET first_seen=least(d.updated,(SELECT min(s.observed) FROM passage_sections s
  WHERE s.account=d.account AND s.record=d.id AND s.kind IN ('document','document-info')));
ALTER TABLE documents ALTER first_seen SET DEFAULT now();

ALTER TABLE passage_sections ADD COLUMN prior_event timestamptz, ADD COLUMN prior_basis text,
  ADD COLUMN prior_precision text, ADD COLUMN retired_at timestamptz;
WITH seq AS (SELECT section,lead(observed) OVER(PARTITION BY account,kind,record,part ORDER BY section) AS retired FROM passage_sections)
UPDATE passage_sections s SET retired_at=seq.retired FROM seq WHERE seq.section=s.section AND NOT s.current;

CREATE VIEW dated_source_versions WITH (security_invoker=true) AS
SELECT v.*,coalesce(t.instant,v.observed) AS event_time,
  CASE WHEN t.instant IS NULL THEN 'first_seen' WHEN v.payload->>'kind'='metric' THEN 'metric_sample'
    WHEN v.payload->>'kind'='state' THEN 'object_creation' ELSE 'run_start' END AS time_basis,
  'instant'::text AS time_precision,v.observed AS first_observed_at
FROM source_versions v CROSS JOIN LATERAL (SELECT CASE v.payload->>'kind'
  WHEN 'run' THEN v.payload->>'start' WHEN 'metric' THEN v.payload#>>'{samples,0,0}' END AS millis) m
CROSS JOIN LATERAL (SELECT CASE WHEN m.millis ~ '^[0-9]{1,13}$' THEN to_timestamp(m.millis::bigint/1000.0)
  WHEN v.payload->>'kind'='state' THEN cortex_source_time(v.payload->>'object_created') END AS instant) t;

CREATE VIEW dated_passages WITH (security_invoker=true) AS
SELECT p.*,CASE WHEN p.current THEN coalesce(t.instant,s.observed) ELSE coalesce(s.prior_event,s.observed) END AS event_time,
  coalesce(CASE WHEN p.current THEN t.basis ELSE s.prior_basis END,'first_seen') AS time_basis,
  coalesce(CASE WHEN p.current THEN t.precision ELSE s.prior_precision END,'instant') AS time_precision,
  s.observed AS first_observed_at,s.retired_at
FROM hydrated_passages p JOIN archive_passages a USING(passage) JOIN passage_sections s USING(section)
LEFT JOIN documents d ON p.kind IN ('document','document-info') AND (d.account,d.id)=(p.account,p.record)
LEFT JOIN chat_files f ON p.kind='attachment' AND f.account=p.account AND f.file_key::text=p.record
LEFT JOIN turns msg ON p.kind IN ('chat','attachment') AND (msg.account,msg.id,msg.turn)=(p.account,coalesce(f.id,p.record),coalesce(f.turn,p.part))
LEFT JOIN source_records r ON p.kind='structured' AND r.account=p.account AND r.project=p.project
  AND jsonb_build_array(r.project,r.source,r.native_id)::text=p.record
LEFT JOIN dated_source_versions v ON v.version=r.current_version AND p.current
LEFT JOIN LATERAL (
  SELECT instant,basis,precision FROM (
    SELECT priorities.*,cortex_source_time(raw) AS instant,
      CASE length(raw) WHEN 4 THEN 'year' WHEN 7 THEN 'month' WHEN 10 THEN 'day' ELSE 'instant' END AS precision
    FROM (VALUES
      (0,d.content_date,coalesce(d.date_basis,'source_date')),
      (1,nullif(d.folder_source#>>'{external,updated}',d.folder_source#>>'{external,published}'),'paper_revision'),
      (2,d.folder_source#>>'{external,published}','publication'),
      (3,d.folder_source->>'folderTime',d.folder_source->>'timeBasis'),
      (4,d.drive->>'modifiedTime','drive_revision'),(5,d.drive->>'createdTime','drive_creation'),
      (6,CASE WHEN p.kind='folder-context' THEN (
        SELECT m->>'created' FROM documents host CROSS JOIN LATERAL jsonb_array_elements(host.folder_source->'metadata') m
        WHERE host.account=p.account AND host.id=p.record AND m->>'path'=p.part LIMIT 1) END,'folder_creation')
    ) priorities(priority,raw,basis)
    UNION ALL SELECT priority,NULL,basis,instant,'instant' FROM (VALUES
      (0,coalesce(msg.message_created,msg.source_time),'chat_message'),(1,msg.folder_created,'folder_creation'),
      (7,v.event_time,v.time_basis),(8,d.first_seen,'first_seen')
    ) typed(priority,instant,basis)
  ) candidates WHERE instant IS NOT NULL ORDER BY priority LIMIT 1
) t ON true;

ALTER TABLE hindsight_passage_receipts ADD COLUMN retained_time timestamptz, ADD COLUMN retained_basis text, ADD COLUMN retained_precision text;

CREATE FUNCTION cortex_retire_section() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.current AND NOT NEW.current THEN NEW.retired_at=now(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER time_retired BEFORE UPDATE OF current ON passage_sections FOR EACH ROW EXECUTE FUNCTION cortex_retire_section();

-- Capture the event metadata of an old version before its source is overwritten.
CREATE FUNCTION cortex_snapshot_clock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE passage_sections s SET prior_event=p.event_time,prior_basis=p.time_basis,prior_precision=p.time_precision
  FROM (SELECT DISTINCT ON (kind,part) kind,part,event_time,time_basis,time_precision FROM dated_passages
    WHERE account=OLD.account AND record=OLD.id AND current AND
    ((TG_TABLE_NAME='documents' AND kind IN ('document','folder-context','document-info')) OR
     (TG_TABLE_NAME='turns' AND kind='chat' AND part=to_jsonb(OLD)->>'turn'))) p
  WHERE s.account=OLD.account AND s.record=OLD.id AND s.current AND s.kind=p.kind AND s.part=p.part;
  RETURN NEW;
END $$;
CREATE TRIGGER document_time_history BEFORE UPDATE OF pages ON documents FOR EACH ROW
  WHEN (OLD.pages IS DISTINCT FROM NEW.pages) EXECUTE FUNCTION cortex_snapshot_clock();
CREATE TRIGGER turn_time_history BEFORE UPDATE OF body ON turns FOR EACH ROW
  WHEN (OLD.body IS DISTINCT FROM NEW.body) EXECUTE FUNCTION cortex_snapshot_clock();
