-- Keep source grants on the original conversation regardless of inferred topic.
CREATE VIEW classification_chats WITH (security_invoker=true) AS
SELECT c.account,c.id AS chat,c.title,c.project AS source_project
FROM chats c LEFT JOIN projects p USING(account,project)
WHERE NOT c.erased AND c.choice IS DISTINCT FROM 'skip' AND p.choice IS DISTINCT FROM 'skip'
AND (c.selected_import OR c.choice='include' OR p.choice='include');

CREATE TABLE exchange_predictions (
  account text, chat text, anchor text, revision text NOT NULL, source_project text NOT NULL, project text NOT NULL,
  content_type text NOT NULL, evidence_turn text NOT NULL, excerpt text NOT NULL, route text NOT NULL, input_coverage text NOT NULL DEFAULT 'full' CHECK(input_coverage IN ('full','sampled')),
  PRIMARY KEY(account,chat,anchor), FOREIGN KEY(account,chat,anchor) REFERENCES turns ON DELETE CASCADE
);
CREATE SEQUENCE exchange_review_revision;
CREATE TABLE exchange_corrections (
  account text, chat text, anchor text, revision text NOT NULL, project text, edit bigint NOT NULL DEFAULT nextval('exchange_review_revision'),
  PRIMARY KEY(account,chat,anchor), FOREIGN KEY(account,chat,anchor) REFERENCES turns ON DELETE CASCADE
);

-- Explicit reply branches follow their actual parent. For linear exports without
-- parent IDs, an assistant reply belongs to the most recent user message.
CREATE FUNCTION chat_exchange_members(w text,c text) RETURNS TABLE(anchor text,turn_ids text[],revision text,context_turn text)
LANGUAGE sql STABLE AS $$
  WITH RECURSIVE ordered AS (
    SELECT t.*,row_number() OVER seq AS n,lag(t.turn) OVER seq AS previous,
      count(*) FILTER(WHERE role='user') OVER seq AS user_group
    FROM turns t WHERE account=w AND id=c AND role IN ('user','assistant') AND body<>'[Generated file]'
    WINDOW seq AS (ORDER BY position NULLS LAST,source_time NULLS LAST,turn)
  ), edges AS (
    SELECT t.*,CASE WHEN t.role='user' THEN NULL WHEN t.parent_id IS NOT NULL THEN p.turn WHEN t.user_group=0 THEN NULL
      ELSE first_value(t.turn) OVER(PARTITION BY t.user_group ORDER BY t.n) END AS parent
    FROM ordered t LEFT JOIN ordered p ON p.turn=t.parent_id
  ), rooted(t,a) AS (
    SELECT turn,turn FROM edges WHERE parent IS NULL OR parent=turn
    UNION ALL SELECT e.turn,r.a FROM rooted r JOIN edges e ON e.parent=r.t AND e.turn<>r.t
  ), exchanges AS (
    SELECT coalesce(r.a,e.turn) AS a,array_agg(e.turn ORDER BY e.n) AS ids,
      jsonb_agg(jsonb_build_array(e.turn,e.role,e.body,e.parent_id) ORDER BY e.n) AS transcript
    FROM edges e LEFT JOIN rooted r ON r.t=e.turn GROUP BY coalesce(r.a,e.turn)
  )
  SELECT x.a,x.ids,encode(sha256(convert_to(jsonb_build_array(x.transcript,p.turn,p.role,right(p.body,600))::text,'UTF8')),'hex'),p.turn
  FROM exchanges x JOIN ordered a ON a.turn=x.a
  LEFT JOIN ordered p ON p.turn=coalesce(a.parent_id,a.previous) AND p.n<a.n AND p.turn<>ALL(x.ids)
$$;

CREATE TABLE exchange_deferrals (
  account text, chat text, anchor text, revision text NOT NULL, retry_at timestamptz NOT NULL,
  PRIMARY KEY(account,chat,anchor), FOREIGN KEY(account,chat,anchor) REFERENCES turns ON DELETE CASCADE
);

CREATE VIEW classified_chat_exchanges WITH (security_invoker=true) AS
SELECT c.account,c.chat,m.anchor,c.title,c.source_project,
  CASE WHEN o.anchor IS NOT NULL THEN coalesce(o.project,c.source_project) ELSE coalesce(p.project,c.source_project) END AS project,
  CASE WHEN o.anchor IS NOT NULL THEN 'owner' WHEN p.project IS DISTINCT FROM c.source_project AND p.anchor IS NOT NULL THEN 'inferred'
    ELSE 'inherited' END AS classification_basis,
  coalesce(p.content_type,'discussion') AS content_type,m.turn_ids,m.context_turn,m.revision AS source_revision,
  encode(sha256(convert_to(jsonb_build_array(m.revision,c.source_project,p.project,p.content_type,o.edit)::text,'UTF8')),'hex') AS revision,p.evidence_turn,p.excerpt AS evidence_excerpt,p.input_coverage,
  (o.anchor IS NOT NULL AND o.revision<>m.revision) AS correction_source_changed,
  CASE WHEN p.anchor IS NOT NULL THEN 'classified' WHEN d.retry_at>now() THEN 'deferred' ELSE 'pending' END AS processing_status
FROM classification_chats c CROSS JOIN LATERAL chat_exchange_members(c.account,c.chat) m
LEFT JOIN exchange_predictions p ON (p.account,p.chat,p.anchor,p.revision)=(c.account,c.chat,m.anchor,m.revision) AND p.source_project=c.source_project
  AND NOT EXISTS (SELECT FROM projects revoked WHERE revoked.account=c.account AND revoked.project=p.project AND revoked.choice='skip')
LEFT JOIN exchange_deferrals d ON (d.account,d.chat,d.anchor,d.revision)=(c.account,c.chat,m.anchor,m.revision)
LEFT JOIN exchange_corrections o ON (o.account,o.chat,o.anchor)=(c.account,c.chat,m.anchor)
  AND NOT EXISTS (SELECT FROM projects revoked WHERE revoked.account=c.account AND revoked.project=o.project AND revoked.choice='skip');

CREATE TABLE exchange_queue (
  account text,chat text,due timestamptz NOT NULL DEFAULT now(),generation bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(account,chat),FOREIGN KEY(account,chat) REFERENCES chats ON DELETE CASCADE
);
CREATE INDEX exchange_queue_due ON exchange_queue(due) WHERE isfinite(due);
INSERT INTO exchange_queue(account,chat) SELECT DISTINCT account,id FROM turns;
CREATE FUNCTION enqueue_chat_exchanges() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO exchange_queue(account,chat) SELECT DISTINCT x.account,x.id FROM changed x JOIN chats c USING(account,id)
  ON CONFLICT(account,chat) DO UPDATE SET due=now(),generation=exchange_queue.generation+1;
  RETURN NULL;
END $$;
CREATE TRIGGER enqueue_exchange_insert AFTER INSERT ON turns REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION enqueue_chat_exchanges();
CREATE TRIGGER enqueue_exchange_update AFTER UPDATE ON turns REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION enqueue_chat_exchanges();
CREATE TRIGGER enqueue_exchange_delete AFTER DELETE ON turns REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION enqueue_chat_exchanges();

-- Moving the whole conversation changes its default even if its turns are unchanged.
CREATE FUNCTION enqueue_refiled_chat() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO exchange_queue(account,chat) VALUES(NEW.account,NEW.id)
  ON CONFLICT(account,chat) DO UPDATE SET due=now(),generation=exchange_queue.generation+1;
  RETURN NULL;
END $$;
CREATE TRIGGER enqueue_refiled_chat AFTER UPDATE OF project ON chats FOR EACH ROW
  WHEN (OLD.project IS DISTINCT FROM NEW.project) EXECUTE FUNCTION enqueue_refiled_chat();
