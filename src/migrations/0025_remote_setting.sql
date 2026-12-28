CREATE TABLE llm_remote_setting (
  singleton boolean PRIMARY KEY CHECK(singleton),
  enabled boolean NOT NULL
);
INSERT INTO llm_remote_setting VALUES(true,true);
