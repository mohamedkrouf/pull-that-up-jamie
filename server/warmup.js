// Run at Docker build time so the model is downloaded once and baked into the image.
import { embedOne } from './embed.js';

const vec = await embedOne('warm up');
console.log(`Model ready (${vec.length} dimensions)`);
