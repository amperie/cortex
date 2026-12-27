-- Extract short affirmative statements; keep the original turn as evidence.
CREATE FUNCTION cortex_link_facts(body text)
RETURNS TABLE(subject text, predicate text, object text, excerpt text)
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT trim(CASE WHEN lower(m[2]) IN ('is the foundation for','is part of') THEN m[3] ELSE m[1] END), CASE lower(m[2])
    WHEN 'is the foundation for' THEN 'builds on' WHEN 'is part of' THEN 'contains'
    WHEN 'depends on' THEN 'builds on' WHEN 'is built on' THEN 'builds on'
    WHEN 'includes' THEN 'contains' WHEN 'references' THEN 'mentions'
    ELSE lower(m[2]) END, trim(CASE WHEN lower(m[2]) IN ('is the foundation for','is part of') THEN m[1] ELSE m[3] END), trim(sentence)
  FROM regexp_split_to_table(body, E'[.!?;\n]+') sentence
  CROSS JOIN LATERAL regexp_matches(trim(sentence),
    '^([[:alnum:]][[:alnum:] &/_-]{0,79}) (builds on|depends on|is built on|is the foundation for|is part of|responds to|contains|includes|revises|mentions|references) ([[:alnum:]][[:alnum:] &/_-]{0,79})$', 'i') m
  WHERE sentence !~* '(^| )(if|maybe|perhaps|could|might|would|not|example|suppose|whether|should)( |$)'
    AND strpos(body, trim(sentence) || '?') = 0
$$;
CREATE TABLE turn_links (
  account text, id text, turn text, subject text, predicate text, object text, excerpt text,
  FOREIGN KEY(account,id,turn) REFERENCES turns(account,id,turn) ON DELETE CASCADE
);
CREATE INDEX turn_links_turn ON turn_links(account,id,turn);
CREATE FUNCTION cortex_refresh_turn_links() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM turn_links WHERE (account,id,turn)=(NEW.account,NEW.id,NEW.turn);
  INSERT INTO turn_links SELECT NEW.account,NEW.id,NEW.turn,f.* FROM cortex_link_facts(NEW.body) f;
  RETURN NEW;
END $$;
CREATE TRIGGER cortex_turn_links AFTER INSERT OR UPDATE OF body ON turns
FOR EACH ROW EXECUTE FUNCTION cortex_refresh_turn_links();
INSERT INTO turn_links SELECT t.account,t.id,t.turn,f.* FROM turns t CROSS JOIN LATERAL cortex_link_facts(t.body) f;
CREATE TABLE link_edits (
  account text, subject text, predicate text, object text, visible boolean NOT NULL,
  PRIMARY KEY(account,subject,predicate,object)
);
