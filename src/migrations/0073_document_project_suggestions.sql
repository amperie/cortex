-- Provisional assignments are distinct from source filing and owner decisions.
CREATE TABLE document_project_reviews (
  account text,id text,PRIMARY KEY(account,id),FOREIGN KEY(account,id) REFERENCES documents ON DELETE CASCADE,
  source_revision text,suggested text,quote text,reviewed boolean NOT NULL DEFAULT false,chosen text,
  retry_at timestamptz NOT NULL DEFAULT now(),edit bigint NOT NULL DEFAULT 0
);

CREATE VIEW filed_documents WITH (security_invoker=true) AS
SELECT d.*,CASE WHEN d.project='Unassigned' AND r.reviewed THEN coalesce(r.chosen,d.project) ELSE d.project END AS filed_project,
  CASE WHEN d.project='Unassigned' AND r.reviewed THEN 'owner' ELSE d.basis END AS filing_basis,
  CASE WHEN d.project='Unassigned' AND r.source_revision=d.revision AND NOT r.reviewed THEN r.suggested END AS suggested_project,
  CASE WHEN d.project='Unassigned' AND r.source_revision=d.revision AND NOT r.reviewed THEN r.quote END AS evidence_excerpt,
  md5(jsonb_build_array(d.revision,r.source_revision,r.suggested,r.reviewed,r.chosen,r.edit)::text) AS filing_revision
FROM classified_documents d LEFT JOIN document_project_reviews r USING(account,id);
