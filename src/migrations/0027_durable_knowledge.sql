ALTER TABLE chat_research_digests ADD COLUMN grouping_key text;
ALTER TABLE ingest_runs DROP CONSTRAINT ingest_runs_status_check;
ALTER TABLE ingest_runs ADD CHECK(status IN ('loading','ready','failed','deleting'));
