ALTER TABLE agent_upload_requests ADD COLUMN phase text NOT NULL DEFAULT 'queued'
 CHECK (phase IN ('queued','scanning','finished','failed','idle')),
 ADD COLUMN last_success timestamptz;
