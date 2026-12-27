CREATE TABLE documents (
 account text, id text, title text NOT NULL, url text, kind text NOT NULL,
 pages jsonb NOT NULL, links jsonb NOT NULL DEFAULT '[]', updated timestamptz DEFAULT now(), PRIMARY KEY(account,id)
);
CREATE TABLE document_links (
 account text,id text,page int,subject text,predicate text,object text,excerpt text,
 FOREIGN KEY(account,id) REFERENCES documents ON DELETE CASCADE
);
CREATE INDEX document_links_source ON document_links(account,id);
