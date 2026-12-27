FROM node:22-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/tsconfig.json ./shared/
COPY web/package.json web/tsconfig.json ./web/
COPY server/package.json server/tsconfig.json ./server/

RUN npm ci --ignore-scripts

COPY shared ./shared
COPY web ./web
COPY server ./server

RUN npm run build

FROM node:22-bookworm-slim AS runner

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DATA_DIR=/data \
    WEB_DIST_DIR=/app/web/dist

WORKDIR /app

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY web/package.json ./web/
COPY server/package.json ./server/

RUN npm ci --omit=dev --ignore-scripts --workspace=@carnet-de-route/shared --workspace=@carnet-de-route/server && npm cache clean --force && node -e "import('better-sqlite3').then((m) => { const db = new m.default(':memory:'); db.close(); })"

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/web/dist ./web/dist
COPY --from=builder /app/server/dist ./server/dist

RUN mkdir -p /data/files /data/backups && chown -R node:node /app /data

USER node

VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/dist/index.js"]
