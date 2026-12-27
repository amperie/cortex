CREATE EXTENSION IF NOT EXISTS vector;
-- Apply after Cortex migrations. This profile is for pinned 384-dimensional models.
CREATE TABLE IF NOT EXISTS passage_embeddings (
  passage bigint REFERENCES archive_passages ON DELETE CASCADE, model text NOT NULL,
  embedding vector(384) NOT NULL, PRIMARY KEY(passage,model)
);
-- Passage-first supports erasure cascades and exact model/passage probes using one index.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_constraint WHERE conrelid='passage_embeddings'::regclass
    AND conname='passage_embeddings_pkey' AND pg_get_constraintdef(oid)='PRIMARY KEY (model, passage)') THEN
    ALTER TABLE passage_embeddings DROP CONSTRAINT passage_embeddings_pkey, ADD PRIMARY KEY(passage,model);
  END IF;
END $$;
