CREATE TABLE topic_settings (
  scope_key text PRIMARY KEY,
  similarity_percent smallint NOT NULL CHECK (similarity_percent BETWEEN 0 AND 100)
);
