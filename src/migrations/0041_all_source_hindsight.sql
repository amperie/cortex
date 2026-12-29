-- Native records that have no text passage of their own. Keep visibility checks
-- on the source rows so edits and withdrawals take effect before the next sync.
CREATE VIEW hindsight_extra_sources AS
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
 AND (c.choice='include' OR p.choice='include')
 UNION ALL
 SELECT d.account,coalesce(to_jsonb(d)->'folder_source'->>'project','Unassigned'),'document-info',d.id,
   concat_ws(E'\n',d.title,d.url,d.drive->>'path',d.drive->>'coverage')
 FROM documents d WHERE NOT EXISTS(SELECT FROM jsonb_array_elements_text(d.pages) page WHERE btrim(page)<>'')
) x;

ALTER VIEW hydrated_passages RENAME TO hydrated_before_hindsight;
CREATE VIEW hydrated_passages AS
SELECT * FROM hydrated_before_hindsight
UNION ALL
SELECT e.account,e.kind,e.record,e.part,s.current,p.passage,p.first_char,p.char_count,p.words,
 e.project,substr(e.body,p.first_char+1,p.char_count) AS excerpt
FROM hindsight_extra_sources e JOIN passage_sections s USING(account,kind,record,part)
JOIN archive_passages p USING(section) WHERE s.current;

CREATE TABLE hindsight_passage_receipts (
 document_id text PRIMARY KEY, passage bigint NOT NULL, account text NOT NULL, project text NOT NULL,
 ready boolean NOT NULL DEFAULT false
);
CREATE INDEX hindsight_receipt_passage ON hindsight_passage_receipts(passage);
