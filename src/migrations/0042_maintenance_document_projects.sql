-- Scope the source archive's RLS settings for the duration of this function.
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
      AND coalesce(pr.choice,'')<>'skip' AND (c.choice='include' OR pr.choice='include')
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
