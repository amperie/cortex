CREATE TABLE topic_discoveries (
  scope_key text PRIMARY KEY,
  workspace_key text NOT NULL,
  model text NOT NULL,
  revision text NOT NULL,
  item_count integer NOT NULL,
  clusters jsonb NOT NULL
);
CREATE INDEX topic_discoveries_workspace ON topic_discoveries(workspace_key);
