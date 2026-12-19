# syntax=docker/dockerfile:1

# ---- Stage 1: build the React frontend -------------------------------------
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

# ---- Stage 2: runtime (Express API + built frontend + transcripts) ---------
# Debian "slim" (glibc), not Alpine: onnxruntime-node ships glibc binaries only.
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=3000 \
    MODEL_CACHE_DIR=/app/.model-cache
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server ./server
COPY raw_data ./raw_data
COPY --from=build /app/dist ./dist

# Download the embedding model at build time: containers start fast and
# never depend on Hugging Face being reachable at runtime.
RUN node server/warmup.js

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.js"]
