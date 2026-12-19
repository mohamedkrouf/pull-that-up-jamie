import { pool } from './db.js';
import { embedOne } from './embed.js';
import { toTerms } from './text.js';

// Column aliases match what the React cards already expect.
const COLS = `c.id, c.video_title AS "videoTitle", c.video_id AS "videoId",
              c.start_time AS "startTime", c.text`;

/**
 * Boolean model: chunk matches if it contains ANY query term (same OR logic as before).
 * Results are ordered by how many terms they match, then by id.
 */
async function booleanSearch(terms, limit, offset) {
  const { rows } = await pool.query(
    `WITH q AS (SELECT to_tsquery('simple', $1) AS query)
     SELECT ${COLS}, ts_rank(c.search_tsv, q.query) AS score, (count(*) OVER ())::int AS total
     FROM chunks c, q
     WHERE c.search_tsv @@ q.query
     ORDER BY score DESC, c.id
     LIMIT $2 OFFSET $3`,
    [terms.join(' | '), limit, offset], // terms are [a-z0-9]+ only, so this is a safe tsquery
  );
  return { total: rows[0]?.total ?? 0, results: rows };
}

/**
 * Vector model, TF-IDF weighting - same formula as the old frontend code:
 *   score = sum over query terms of  (count / words_in_chunk) * ln(N / df)
 * df and counts come straight from the Postgres full-text index.
 */
async function tfidfSearch(terms, limit, offset) {
  const { rows } = await pool.query(
    `WITH n AS (SELECT count(*)::float8 AS total FROM chunks),
     terms AS (
       SELECT t.term, ln(n.total / d.df) AS idf
       FROM unnest($1::text[]) AS t(term)
       CROSS JOIN n
       CROSS JOIN LATERAL (
         SELECT count(*)::float8 AS df FROM chunks WHERE search_tsv @@ plainto_tsquery('simple', t.term)
       ) d
       WHERE d.df > 0
     ),
     scored AS (
       SELECT ${COLS},
              SUM(array_length(u.positions, 1)::float8 / c.word_count * terms.idf) AS score
       FROM chunks c
       CROSS JOIN LATERAL unnest(c.search_tsv) AS u(lexeme, positions, weights)
       JOIN terms ON terms.term = u.lexeme
       WHERE c.search_tsv @@ to_tsquery('simple', $2)
       GROUP BY c.id
     )
     SELECT *, (count(*) OVER ())::int AS total
     FROM scored
     WHERE score > 0
     ORDER BY score DESC, id
     LIMIT $3 OFFSET $4`,
    [terms, terms.join(' | '), limit, offset],
  );
  return { total: rows[0]?.total ?? 0, results: rows };
}

/** Vector model, cosine similarity between the embedded query and every stored chunk embedding. */
async function cosineSearch(query, limit, offset) {
  const vector = `[${(await embedOne(query)).join(',')}]`;
  const { rows } = await pool.query(
    `SELECT ${COLS}, 1 - (c.embedding <=> $1::vector) AS score
     FROM chunks c
     ORDER BY c.embedding <=> $1::vector
     LIMIT $2 OFFSET $3`,
    [vector, limit, offset],
  );
  return { total: null, results: rows }; // "total" is meaningless for nearest-neighbour search
}

export async function search({ q, mode, limit, offset }) {
  if (mode === 'cosine') return cosineSearch(q, limit, offset);
  const terms = toTerms(q);
  if (terms.length === 0) return { total: 0, results: [] };
  return mode === 'tfidf' ? tfidfSearch(terms, limit, offset) : booleanSearch(terms, limit, offset);
}
