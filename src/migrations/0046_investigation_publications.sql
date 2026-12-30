CREATE TABLE investigation_publications (
 account text NOT NULL, project text NOT NULL, source text NOT NULL, native_id text NOT NULL,
 edition integer NOT NULL, document_id text NOT NULL, PRIMARY KEY(account,project,source,native_id)
);
