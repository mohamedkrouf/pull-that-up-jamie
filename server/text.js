/**
 * Same cleaning as the old preprocess.py (lowercase, keep only a-z and 0-9), plus whitespace
 * normalisation: the transcripts contain non-breaking spaces that JavaScript and Postgres
 * disagree about, so the result is always plain words separated by single ASCII spaces.
 */
export const cleanText = (text) =>
  text.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();

/** Unique search terms from a user query (cleaned, capped so a huge query can't be abused). */
export function toTerms(query, max = 12) {
  const words = cleanText(query).split(/\s+/).filter(Boolean);
  return [...new Set(words)].slice(0, max);
}
