ALTER TABLE watched_folders DROP CONSTRAINT watched_folders_kind_check,
 ADD CHECK(kind IN ('claude-export','chatgpt-export','markdown')),
 ADD COLUMN origin text NOT NULL DEFAULT '';
ALTER TABLE documents ADD COLUMN folder_source jsonb;
CREATE INDEX markdown_sources ON documents(account,(folder_source->>'device')) WHERE folder_source IS NOT NULL;
CREATE TABLE markdown_staging(account text,device text,hash text,body text NOT NULL,PRIMARY KEY(account,device,hash));
CREATE TABLE markdown_scans(account text,device text,token text NOT NULL,PRIMARY KEY(account,device));
-- Keep each source's visibility check on its own join path.
CREATE OR REPLACE VIEW hydrated_passages AS
SELECT s.account,s.kind,s.record,s.part,s.current,p.passage,p.first_char,p.char_count,p.words,
  c.project,substr(coalesce(s.archived_body,t.body),p.first_char+1,p.char_count) AS excerpt
FROM passage_sections s JOIN archive_passages p USING(section)
JOIN chats c ON (c.account,c.id)=(s.account,s.record)
JOIN turns t ON (t.account,t.id,t.turn)=(s.account,s.record,s.part)
LEFT JOIN projects pr ON (pr.account,pr.project)=(c.account,c.project)
WHERE s.kind='chat' AND NOT c.erased AND coalesce(pr.choice,'')<>'skip'
  AND coalesce(c.choice,'')<>'skip' AND (c.choice='include' OR pr.choice='include')
UNION ALL
SELECT s.account,s.kind,s.record,s.part,s.current,p.passage,p.first_char,p.char_count,p.words,
  coalesce(d.folder_source->>'project','Unassigned') AS project,substr(coalesce(s.archived_body,d.pages->>(s.part::int-1)),p.first_char+1,p.char_count)
FROM passage_sections s JOIN archive_passages p USING(section)
JOIN documents d ON (d.account,d.id)=(s.account,s.record)
WHERE s.kind='document';
