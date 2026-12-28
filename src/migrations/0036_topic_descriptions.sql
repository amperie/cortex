CREATE TABLE topic_descriptions (
  topic_key text PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 42),
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 180)
);
CREATE TABLE topic_edits (
  scope_key text NOT NULL, member_key text NOT NULL, bucket uuid,
  PRIMARY KEY(scope_key,member_key)
);
CREATE TABLE topic_names (
  scope_key text NOT NULL, bucket uuid NOT NULL, name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 42),
  PRIMARY KEY(scope_key,bucket)
);
