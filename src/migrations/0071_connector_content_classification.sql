ALTER TABLE watched_folders ADD COLUMN default_content_type text CHECK(default_content_type IN ('result','description','summary','note'));
CREATE TABLE document_note_declarations(
  account text NOT NULL,id text NOT NULL,declaration jsonb NOT NULL,
  PRIMARY KEY(account,id),FOREIGN KEY(account,id) REFERENCES documents(account,id) ON DELETE CASCADE
);
CREATE INDEX declarations_type ON document_note_declarations(account,(declaration->>'content_type'));

CREATE FUNCTION cortex_github_type(path text,has_content boolean) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN path ~* '\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|parquet|arrow|bin|wasm|woff2?|mp[34])$' THEN 'asset'
    WHEN NOT has_content THEN 'unclassified'
    WHEN path ~* '(^|/)(readme|changelog|contributing|license)(\.txt)?$|\.(md|markdown|rst|adoc|asciidoc)$' THEN 'documentation'
    WHEN path ~* '(^|/)(dockerfile(\.[^/]+)?|makefile|cmakelists\.txt)$|\.(ya?ml|toml|ini|cfg|json|lock|properties)$' THEN 'configuration'
    WHEN path ~* '\.(m?[jt]sx?|c[jt]s|pyi?|c|cc|cpp|cxx|h|hpp|cs|java|kt|kts|rs|go|rb|php|sh|bash|zsh|ps1|sql|r|jl|lua|swift|scala|m|dart|vue|html?|css|scss|ipynb)$' THEN 'code'
    ELSE 'unclassified' END
$$;

-- Folder descriptors use the existing line-based project/idea convention; nearest ancestor wins.
CREATE FUNCTION cortex_folder_note_type(metadata jsonb) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT label FROM jsonb_array_elements(CASE WHEN jsonb_typeof(metadata)='array' THEN metadata ELSE '[]'::jsonb END) WITH ORDINALITY m(entry,n)
  CROSS JOIN LATERAL (SELECT replace(ltrim(entry->>'body',chr(65279)),E'\r\n',E'\n') AS body) raw
  CROSS JOIN LATERAL (SELECT CASE WHEN left(body,4)=E'---\n' THEN split_part(substr(body,5),E'\n---',1) ELSE body END AS header) h
  CROSS JOIN LATERAL (SELECT substring(header FROM '(?n)^content_type:[ \t]*(result|description|summary|note)[ \t]*$') AS label) v
  WHERE label IS NOT NULL ORDER BY n DESC LIMIT 1
$$;

CREATE VIEW classified_documents WITH (security_invoker=true) AS
SELECT d.account,d.id,coalesce(d.folder_source->>'project','Unassigned') AS source_project,
  coalesce(n.declaration->>'project',d.folder_source->>'project','Unassigned') AS project,n.declaration->>'project_name' AS project_name,
  coalesce(n.declaration->>'title',d.title) AS title,d.kind,d.url,d.updated,t.content_type,t.basis,1 AS rule_version,
  coalesce(n.declaration->'references','[]'::jsonb) || CASE WHEN d.kind='github' THEN
    jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('type','git_revision','repository',lower(d.folder_source->>'project'),
      'commit',d.folder_source->>'commit','path',d.folder_source->>'path','url',d.url))) ELSE '[]'::jsonb END AS references_json,
  CASE WHEN e.has_content THEN 'text' ELSE 'metadata' END AS coverage,n.declaration->>'diagnostic' AS diagnostic,
  md5(jsonb_build_array(d.updated,t.content_type,t.basis,n.declaration,d.folder_source->>'project',d.folder_source->>'commit',d.folder_source->>'path',1)::text) AS revision
FROM documents d LEFT JOIN document_note_declarations n USING(account,id)
LEFT JOIN watched_folders w ON w.account=d.account AND w.device=d.folder_source->>'device' AND w.id::text=d.folder_source->>'folderId'
CROSS JOIN LATERAL (SELECT cortex_folder_note_type(d.folder_source->'metadata') AS folder_type,
  NOT (coalesce(d.folder_source->>'content','')='metadata' OR d.kind='file' AND NOT (d.folder_source ? 'content') AND d.pages=jsonb_build_array(d.title)) AS has_content) e
CROSS JOIN LATERAL (SELECT CASE
  WHEN NOT e.has_content THEN CASE WHEN d.kind='github' THEN cortex_github_type(d.title,false) ELSE 'unclassified' END
  WHEN n.declaration ? 'content_type' THEN n.declaration->>'content_type'
  WHEN e.folder_type IS NOT NULL THEN e.folder_type
  WHEN w.default_content_type IS NOT NULL THEN w.default_content_type
  WHEN d.kind='github' THEN cortex_github_type(d.title,true)
  WHEN d.kind='markdown' OR d.kind='file' AND d.title ~* '\.(md|markdown)$' THEN 'note'
  WHEN d.kind IN ('pdf','website','google-drive') THEN 'documentation' ELSE 'unclassified' END AS content_type,
  CASE WHEN NOT e.has_content THEN 'path_only' WHEN n.declaration ? 'content_type' THEN 'authored'
    WHEN e.folder_type IS NOT NULL THEN 'folder_metadata' WHEN w.default_content_type IS NOT NULL THEN 'folder_default'
    WHEN d.kind='github' THEN 'repository_path' ELSE 'source_kind' END AS basis) t
WHERE coalesce(d.folder_source->>'present','true')<>'false' AND d.import_enabled;

CREATE VIEW classified_source_records WITH (security_invoker=true) AS
SELECT r.account,r.project,r.source,r.native_id,v.version,coalesce(v.payload->>'title',r.native_id) AS title,
  CASE WHEN r.source='mlflow-runs' THEN 'run' WHEN r.source='mlflow-metrics' THEN 'measurement' ELSE 'unclassified' END AS content_type,
  'source_kind'::text AS basis,1 AS rule_version,'structured'::text AS coverage,NULL::text AS diagnostic,
  CASE WHEN r.source IN ('mlflow-runs','mlflow-metrics') THEN
    jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('type','mlflow_run','run_id',
      CASE WHEN r.source='mlflow-runs' THEN r.native_id ELSE v.payload->>'run' END,
      'tracking_instance',v.payload->>'tracking_instance','experiment_id',v.payload->>'experiment'))) ||
    CASE WHEN v.payload ? 'git_revision' THEN jsonb_build_array(v.payload->'git_revision') ELSE '[]'::jsonb END
  ELSE '[]'::jsonb END AS references_json
FROM source_records r JOIN source_versions v ON (v.account,v.project,v.source,v.native_id,v.version)=(r.account,r.project,r.source,r.native_id,r.current_version)
WHERE r.visible;
