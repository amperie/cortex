CREATE TABLE investigation_runs (
 id uuid PRIMARY KEY, account text NOT NULL, project text NOT NULL, bank text NOT NULL,
 revision text NOT NULL, request jsonb NOT NULL, stage text NOT NULL, checkpoint jsonb NOT NULL,
 updated timestamptz NOT NULL DEFAULT now()
);
