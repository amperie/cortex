ALTER TABLE chats ADD COLUMN selected_import boolean NOT NULL DEFAULT false;
ALTER TABLE worker_chat_requests ADD COLUMN direct boolean NOT NULL DEFAULT false;

-- Match discovery's treatment of missing project metadata.
CREATE FUNCTION live_chat_skips(workspace text, library jsonb)
RETURNS TABLE(id text, reason text) LANGUAGE sql STABLE AS $$
  SELECT j.id, CASE WHEN c.erased THEN 'Chat was erased'
    WHEN c.choice='skip' THEN 'Chat explicitly skipped'
    ELSE 'Project explicitly skipped: ' || p.project END
  FROM jsonb_to_recordset(library) j(id text, project text)
  LEFT JOIN chats c ON c.account=workspace AND c.id=j.id
  LEFT JOIN projects p ON p.account=workspace AND p.project=coalesce(nullif(nullif(j.project,''),'Unassigned'),c.project,'Unassigned')
  WHERE c.erased OR c.choice='skip' OR p.choice='skip'
$$;

CREATE OR REPLACE VIEW hydrated_source_passages AS
SELECT s.account,s.kind,s.record,s.part,s.current,p.passage,p.first_char,p.char_count,p.words,
  c.project,substr(coalesce(s.archived_body,t.body),p.first_char+1,p.char_count) AS excerpt
FROM passage_sections s JOIN archive_passages p USING(section)
JOIN chats c ON (c.account,c.id)=(s.account,s.record)
JOIN turns t ON (t.account,t.id,t.turn)=(s.account,s.record,s.part)
LEFT JOIN projects pr ON (pr.account,pr.project)=(c.account,c.project)
WHERE s.kind='chat' AND NOT c.erased AND coalesce(pr.choice,'')<>'skip'
  AND coalesce(c.choice,'')<>'skip' AND (c.selected_import OR c.choice='include' OR pr.choice='include')
UNION ALL
SELECT s.account,s.kind,s.record,s.part,s.current,p.passage,p.first_char,p.char_count,p.words,
  coalesce(d.folder_source->>'project','Unassigned') AS project,substr(coalesce(s.archived_body,d.pages->>(s.part::int-1)),p.first_char+1,p.char_count)
FROM passage_sections s JOIN archive_passages p USING(section)
JOIN documents d ON (d.account,d.id)=(s.account,s.record)
WHERE s.kind='document';

CREATE OR REPLACE VIEW hindsight_extra_sources AS
SELECT x.*,encode(sha256(convert_to(x.body,'UTF8')),'hex') AS part
FROM (
 SELECT r.account,r.project,'structured'::text AS kind,
   jsonb_build_array(r.project,r.source,r.native_id)::text AS record,
   concat_ws(E'\n',r.source,r.native_id,v.payload::text) AS body
 FROM source_records r JOIN source_versions v ON v.version=r.current_version WHERE r.visible
 UNION ALL
 SELECT f.account,c.project,'attachment',f.file_key::text,
   concat_ws(E'\n',f.name,f.status,(SELECT string_agg(k.points::text,E'\n' ORDER BY k.format)
     FROM artifact_knowledge k WHERE (k.account,k.sha256)=(f.account,f.sha256)))
 FROM chat_files f JOIN chats c USING(account,id) LEFT JOIN projects p USING(account,project)
 WHERE NOT c.erased AND coalesce(c.choice,'')<>'skip' AND coalesce(p.choice,'')<>'skip'
 AND (c.selected_import OR c.choice='include' OR p.choice='include')
 UNION ALL
 SELECT d.account,coalesce(to_jsonb(d)->'folder_source'->>'project','Unassigned'),'document-info',d.id,
   concat_ws(E'\n',d.title,d.url,d.drive->>'path',d.drive->>'coverage')
 FROM documents d WHERE NOT EXISTS(SELECT FROM jsonb_array_elements_text(d.pages) page WHERE btrim(page)<>'')
) x;


CREATE OR REPLACE VIEW maintenance_groups AS
SELECT d.account,c.project,d.id AS chat,g.n::int AS slot,g.item,
       md5(jsonb_build_array(g.item, evidence.bodies)::text) AS revision, evidence.bodies
FROM chat_research_digests d JOIN chats c USING(account,id)
LEFT JOIN projects p USING(account,project)
CROSS JOIN LATERAL jsonb_array_elements(d.knowledge_groups) WITH ORDINALITY g(item,n)
CROSS JOIN LATERAL (SELECT jsonb_object_agg(t.turn,t.body) AS bodies FROM turns t
  WHERE t.account=d.account AND t.id=d.id AND t.turn IN
  (SELECT x->>'turn' FROM jsonb_array_elements(g.item->'citations') x)) evidence
WHERE NOT c.erased AND coalesce(c.choice,'') <> 'skip' AND coalesce(p.choice,'') <> 'skip'
  AND (c.selected_import OR c.choice='include' OR p.choice='include');


CREATE OR REPLACE FUNCTION maintenance_inventory(a text,p text,wanted jsonb DEFAULT NULL)
RETURNS TABLE(account text,project text,chat text,slot integer,item jsonb,revision text,bodies jsonb)
LANGUAGE plpgsql STABLE AS $$
#variable_conflict use_column
DECLARE
  prior_account text := current_setting('cortex.account',true);
  prior_project text := current_setting('cortex.project',true);
BEGIN
  PERFORM set_config('cortex.account',a,true),set_config('cortex.project',p,true);
  RETURN QUERY
  WITH eligible AS (
    SELECT c.* FROM chats c LEFT JOIN projects pr USING(account,project)
    WHERE c.account=a AND c.project=p AND NOT c.erased AND coalesce(c.choice,'')<>'skip'
      AND coalesce(pr.choice,'')<>'skip' AND (c.selected_import OR c.choice='include' OR pr.choice='include')
  ), evidence(kind,identity,label,body) AS (
    SELECT 'chat',jsonb_build_array(c.id),c.title,coalesce(d.points::text,c.title)
      FROM eligible c LEFT JOIN chat_research_digests d USING(account,id)
    UNION ALL
    SELECT 'turn',jsonb_build_array(t.id,t.turn),left(t.body,180),t.body FROM turns t JOIN eligible c USING(account,id)
      LEFT JOIN chat_research_digests d USING(account,id) WHERE d.knowledge_groups IS NULL
    UNION ALL
    SELECT 'doc',jsonb_build_array(d.id),d.title,jsonb_build_array(d.title,d.url,d.original_sha256,d.drive)::text
      FROM documents d WHERE d.account=a AND p=coalesce(d.folder_source->>'project','Unassigned')
    UNION ALL
    SELECT 'page',jsonb_build_array(d.id,n),d.title||' · page '||n,body FROM documents d
      CROSS JOIN LATERAL jsonb_array_elements_text(d.pages) WITH ORDINALITY pages(body,n)
      WHERE d.account=a AND p=coalesce(d.folder_source->>'project','Unassigned') AND d.kind<>'google-drive'
    UNION ALL
    SELECT DISTINCT 'artifact',jsonb_build_array(f.sha256,k.format,coalesce(point->>'locator','line '||(point->>'line'))),
      left(point->>'text',180),point::text FROM chat_files f JOIN eligible c USING(account,id)
      JOIN artifact_knowledge k USING(account,sha256) CROSS JOIN LATERAL jsonb_array_elements(k.points) point
    UNION ALL
    SELECT 'source',jsonb_build_array(p,r.source,r.native_id),coalesce(v.payload->>'title',r.native_id),v.payload::text
      FROM source_records r JOIN source_versions v ON v.version=r.current_version
      WHERE r.account=a AND r.project=p AND r.visible
  )
  SELECT g.account,g.project,g.chat,g.slot,g.item,g.revision,g.bodies FROM maintenance_groups g WHERE g.account=a AND g.project=p
    AND (wanted IS NULL OR (g.chat,g.slot) IN (SELECT x->>'chat',(x->>'slot')::int FROM jsonb_array_elements(wanted) x))
  UNION ALL
  SELECT a,p,jsonb_build_array(kind,identity)::text,0,
    jsonb_build_object('label',label,'category',kind,'identity',identity,'citations',
      jsonb_build_array(jsonb_build_object('turn',kind,'start',0,'end',400))),
    md5(jsonb_build_array(kind,identity,label,body)::text),jsonb_build_object(kind,left(body,400))
  FROM evidence WHERE wanted IS NULL OR jsonb_build_array(kind,identity)::text IN
    (SELECT x->>'chat' FROM jsonb_array_elements(wanted) x WHERE x->>'slot'='0');
  PERFORM set_config('cortex.account',coalesce(prior_account,''),true),
          set_config('cortex.project',coalesce(prior_project,''),true);
END $$;
