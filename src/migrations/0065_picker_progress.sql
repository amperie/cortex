ALTER TABLE worker_chat_requests ADD COLUMN progress_at timestamptz, ADD COLUMN receipts jsonb NOT NULL DEFAULT '{}'::jsonb;
