CREATE TABLE attachment_blobs (
 account text NOT NULL, sha256 text NOT NULL, bytes bytea NOT NULL,
 PRIMARY KEY(account,sha256)
);
CREATE TABLE chat_files (
 file_key bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 account text NOT NULL,id text NOT NULL,turn text NOT NULL,ref text NOT NULL,
 name text NOT NULL,status text NOT NULL,sha256 text, size_bytes bigint,
 PRIMARY KEY(account,id,turn,ref),
 FOREIGN KEY(account,id,turn) REFERENCES turns ON DELETE CASCADE,
 FOREIGN KEY(account,sha256) REFERENCES attachment_blobs
);
CREATE INDEX chat_files_blob ON chat_files(account,sha256);
