CREATE TABLE file_objects (
  id uuid PRIMARY KEY, bucket text NOT NULL, version text,
  created timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE attachment_blobs ALTER COLUMN bytes DROP NOT NULL;
ALTER TABLE attachment_blobs ADD COLUMN object_id uuid UNIQUE REFERENCES file_objects;
ALTER TABLE attachment_blobs ADD CHECK ((bytes IS NULL) <> (object_id IS NULL));
ALTER TABLE documents ADD COLUMN original_sha256 text;
ALTER TABLE documents ADD FOREIGN KEY(account,original_sha256) REFERENCES attachment_blobs(account,sha256);
ALTER TABLE documents ADD COLUMN original_size bigint;
