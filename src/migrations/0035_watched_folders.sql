CREATE TABLE watched_folders (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 device text NOT NULL, account text NOT NULL, kind text NOT NULL CHECK(kind IN ('claude-export','chatgpt-export')),
 folder text NOT NULL, enabled boolean NOT NULL, checked timestamptz, errors integer,
 UNIQUE(device,folder)
);
