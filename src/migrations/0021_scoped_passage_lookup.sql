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
  'Unassigned'::text AS project,substr(coalesce(s.archived_body,d.pages->>(s.part::int-1)),p.first_char+1,p.char_count)
FROM passage_sections s JOIN archive_passages p USING(section)
JOIN documents d ON (d.account,d.id)=(s.account,s.record)
WHERE s.kind='document';

-- Used by frozen-search high-water marks, thread follow-ups and job claiming.
CREATE INDEX source_changes_scope_cutoff ON source_changes(account,project,change_id DESC);
CREATE INDEX evidence_questions_thread ON evidence_questions(selection,created DESC);
CREATE INDEX evidence_questions_pending ON evidence_questions(created) WHERE state='queued';
