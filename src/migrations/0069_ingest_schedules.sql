CREATE TABLE ingest_schedules (
 account text PRIMARY KEY,
 enabled boolean NOT NULL,
 minutes integer NOT NULL CHECK(minutes IN (15,60,720,1440,10080)),
 selection jsonb NOT NULL,
 revision bigint NOT NULL DEFAULT 1,
 next_run timestamptz, last_run timestamptz, status text,
 job uuid
);
CREATE INDEX ingest_schedules_due ON ingest_schedules(next_run) WHERE enabled;
ALTER TABLE watched_folders ADD COLUMN scheduled_scan uuid;
CREATE UNIQUE INDEX watched_scan_ticket ON watched_folders(scheduled_scan) WHERE scheduled_scan IS NOT NULL;
CREATE TABLE scheduled_folder_chats (
 folder_id bigint NOT NULL REFERENCES watched_folders ON DELETE CASCADE, chat text NOT NULL,
 PRIMARY KEY(folder_id,chat)
);
CREATE FUNCTION clear_scheduled_members() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM scheduled_folder_chats WHERE folder_id=NEW.id;
 RETURN NEW;
END $$;
CREATE TRIGGER clear_scheduled_members AFTER UPDATE OF scheduled_scan ON watched_folders
 FOR EACH ROW WHEN (OLD.scheduled_scan IS DISTINCT FROM NEW.scheduled_scan)
 EXECUTE FUNCTION clear_scheduled_members();
