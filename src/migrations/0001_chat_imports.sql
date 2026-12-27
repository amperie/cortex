CREATE TABLE IF NOT EXISTS state (id int PRIMARY KEY CHECK(id=1), revision bigint NOT NULL);
INSERT INTO state VALUES (1,0) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS projects (account text, project text, choice text, PRIMARY KEY(account,project));
CREATE TABLE IF NOT EXISTS chats (
 account text, id text, project text NOT NULL, title text NOT NULL, choice text,
 observed timestamptz DEFAULT now(), imported timestamptz, erased boolean DEFAULT false,
 PRIMARY KEY(account,id)
);
CREATE TABLE IF NOT EXISTS turns (account text,id text,turn text,role text,body text,
 PRIMARY KEY(account,id,turn), FOREIGN KEY(account,id) REFERENCES chats(account,id));
CREATE TABLE IF NOT EXISTS workers (device text PRIMARY KEY, seen timestamptz, revision bigint);
CREATE TABLE IF NOT EXISTS feeds(device text,account text,kind text,seen timestamptz,errors int,
 PRIMARY KEY(device,account,kind));
ALTER TABLE turns ADD COLUMN IF NOT EXISTS source_time timestamptz;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS parent_id text;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS position int;
