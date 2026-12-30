-- A later metadata correction must not change the date shown by a known-by query.
CREATE TABLE passage_clock_history (
  passage bigint NOT NULL REFERENCES archive_passages ON DELETE CASCADE,
  changed_at timestamptz NOT NULL, event_time timestamptz NOT NULL,
  time_basis text NOT NULL,time_precision text NOT NULL,PRIMARY KEY(passage,changed_at)
);
ALTER VIEW dated_passages RENAME TO current_dated_passages;
CREATE VIEW dated_passages WITH (security_invoker=true) AS
SELECT p.account,p.kind,p.record,p.part,p.current,p.passage,p.first_char,p.char_count,p.words,p.project,p.excerpt,
  coalesce(h.event_time,p.event_time) AS event_time,coalesce(h.time_basis,p.time_basis) AS time_basis,
  coalesce(h.time_precision,p.time_precision) AS time_precision,p.first_observed_at,p.retired_at
FROM current_dated_passages p LEFT JOIN LATERAL (
  SELECT c.event_time,c.time_basis,c.time_precision FROM passage_clock_history c WHERE c.passage=p.passage
    AND c.changed_at>nullif(current_setting('cortex.known_by',true),'')::timestamptz
  ORDER BY c.changed_at LIMIT 1
) h ON true;

CREATE FUNCTION cortex_preserve_clock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO passage_clock_history(passage,changed_at,event_time,time_basis,time_precision)
  SELECT passage,now(),event_time,time_basis,time_precision FROM current_dated_passages p
  WHERE p.account=OLD.account AND p.record=OLD.id AND p.current AND
    ((TG_TABLE_NAME='documents' AND p.kind IN ('document','document-info','folder-context')) OR
     (TG_TABLE_NAME='turns' AND p.kind='chat' AND p.part=to_jsonb(OLD)->>'turn'))
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER document_clock_history BEFORE UPDATE OF content_date,date_basis,drive,folder_source ON documents
FOR EACH ROW WHEN ((OLD.content_date,OLD.date_basis,OLD.drive,OLD.folder_source) IS DISTINCT FROM
                   (NEW.content_date,NEW.date_basis,NEW.drive,NEW.folder_source)) EXECUTE FUNCTION cortex_preserve_clock();
CREATE TRIGGER message_clock_history BEFORE UPDATE OF source_time,message_created,folder_created ON turns
FOR EACH ROW WHEN ((OLD.source_time,OLD.message_created,OLD.folder_created) IS DISTINCT FROM
                   (NEW.source_time,NEW.message_created,NEW.folder_created)) EXECUTE FUNCTION cortex_preserve_clock();
