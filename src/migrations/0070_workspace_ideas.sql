CREATE TABLE workspace_ideas (
 account text NOT NULL,
 project text NOT NULL,
 id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision > 0),
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 16000),
 status text NOT NULL CHECK(status IN ('Draft','Developing','Pursued','Deferred','Abandoned')),
 passages jsonb NOT NULL,
 updated timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account,project,id,revision)
);
