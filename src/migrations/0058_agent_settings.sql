CREATE TABLE agent_settings(device text PRIMARY KEY,revision integer NOT NULL,settings jsonb NOT NULL);
CREATE TABLE agent_enrollments(device text PRIMARY KEY,account text NOT NULL);
