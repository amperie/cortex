CREATE TABLE workspace_names (account text PRIMARY KEY, display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 100));
