CREATE TABLE artifact_knowledge (
  account text NOT NULL,
  sha256 text NOT NULL,
  format text NOT NULL,
  points jsonb NOT NULL,
  PRIMARY KEY(account,sha256,format),
  FOREIGN KEY(account,sha256) REFERENCES attachment_blobs ON DELETE CASCADE
);
