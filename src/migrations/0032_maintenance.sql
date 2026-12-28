CREATE TABLE maintenance_sweeps (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account text NOT NULL, project text NOT NULL, lane text NOT NULL CHECK(lane IN ('full','changes')),
  started timestamptz NOT NULL DEFAULT now(), finished timestamptz
);
CREATE UNIQUE INDEX maintenance_active ON maintenance_sweeps(account,project,lane) WHERE finished IS NULL;
CREATE TABLE maintenance_items (
  sweep bigint REFERENCES maintenance_sweeps ON DELETE CASCADE,
  chat text, slot integer, revision text NOT NULL, terms text[] NOT NULL,
  outcome text, retry_at timestamptz, PRIMARY KEY(sweep,chat,slot)
);
CREATE INDEX maintenance_due ON maintenance_items(sweep,chat COLLATE "C",slot) WHERE outcome IS NULL;
CREATE INDEX maintenance_terms ON maintenance_items USING gin(terms);
CREATE TABLE maintenance_reviews (
  fingerprint text PRIMARY KEY, account text NOT NULL, project text NOT NULL,
  refs jsonb NOT NULL, context jsonb NOT NULL, policy text NOT NULL, action text NOT NULL, reason text NOT NULL,
  status text NOT NULL CHECK(status IN ('keep','pending','approved','denied','stale','reversed')),
  created timestamptz NOT NULL DEFAULT now(), decided timestamptz, reviewer text
);
CREATE INDEX maintenance_queue ON maintenance_reviews(account,project,status,created);
CREATE VIEW maintenance_groups AS
SELECT d.account,c.project,d.id AS chat,g.n::int AS slot,g.item,
       md5(jsonb_build_array(g.item, evidence.bodies)::text) AS revision, evidence.bodies
FROM chat_research_digests d JOIN chats c USING(account,id)
LEFT JOIN projects p USING(account,project)
CROSS JOIN LATERAL jsonb_array_elements(d.knowledge_groups) WITH ORDINALITY g(item,n)
CROSS JOIN LATERAL (SELECT jsonb_object_agg(t.turn,t.body) AS bodies FROM turns t
  WHERE t.account=d.account AND t.id=d.id AND t.turn IN
  (SELECT x->>'turn' FROM jsonb_array_elements(g.item->'citations') x)) evidence
WHERE NOT c.erased AND coalesce(c.choice,'') <> 'skip' AND coalesce(p.choice,'') <> 'skip'
  AND (c.choice='include' OR p.choice='include');

