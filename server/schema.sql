-- Idempotent: safe to run on every start.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS chunks (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source      TEXT        NOT NULL,            -- transcript file, e.g. episode_1.txt
  chunk_idx   INTEGER     NOT NULL,            -- position inside that file
  video_title TEXT        NOT NULL,
  video_id    TEXT        NOT NULL DEFAULT '', -- YouTube id ('' if unknown)
  start_time  INTEGER     NOT NULL,            -- seconds from the start of the video
  text        TEXT        NOT NULL,            -- original text shown to the user
  text_clean  TEXT        NOT NULL,            -- words [a-z0-9]+ joined by single spaces (see server/text.js)
  embedding   vector(384) NOT NULL,            -- all-MiniLM-L6-v2, L2-normalised

  -- Boolean + TF-IDF models: inverted index maintained by Postgres itself.
  -- 'simple' = no stemming / no stop-words, i.e. exact terms like the old JSON index.
  search_tsv  tsvector GENERATED ALWAYS AS (to_tsvector('simple', text_clean)) STORED,
  word_count  INTEGER  GENERATED ALWAYS AS
              (GREATEST(cardinality(regexp_split_to_array(btrim(text_clean), '\s+')), 1)) STORED,

  UNIQUE (source, chunk_idx)
);

CREATE INDEX IF NOT EXISTS chunks_search_tsv_idx ON chunks USING GIN (search_tsv);

-- Cosine search does an exact scan, which is fast at ~30k rows.
-- If the table grows to hundreds of thousands of rows, add an ANN index:
--   CREATE INDEX chunks_embedding_hnsw ON chunks USING hnsw (embedding vector_cosine_ops);
