import path from 'node:path';
import { env, pipeline } from '@xenova/transformers';

// Same model family as the old Python pipeline (all-MiniLM-L6-v2, 384 dims).
// Ingestion and queries both go through this file, so the vectors are always comparable.
const MODEL = 'Xenova/all-MiniLM-L6-v2';

// Where the ONNX model is cached. The Dockerfile bakes it into the image at build time.
env.cacheDir = process.env.MODEL_CACHE_DIR ?? path.resolve('.model-cache');

let extractor; // lazily created, shared by every request
const getExtractor = () => (extractor ??= pipeline('feature-extraction', MODEL));

/** texts: string[] -> number[][] (each vector has 384 values, L2-normalised) */
export async function embed(texts) {
  const run = await getExtractor();
  const output = await run(texts, { pooling: 'mean', normalize: true });
  return output.tolist();
}

export async function embedOne(text) {
  return (await embed([text]))[0];
}
