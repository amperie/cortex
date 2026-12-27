-- Optional for large scopes after benchmarking filtered recall against exact search.
CREATE INDEX CONCURRENTLY IF NOT EXISTS passage_embedding_cosine
  ON passage_embeddings USING hnsw(embedding vector_cosine_ops);
