# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY service/package.json service/
RUN npm ci -w service
COPY mobile/src/regions mobile/src/regions
COPY service service/
RUN npm run build:regions -w service \
  && npm run build -w service \
  && npm prune -w service --omit=dev

FROM node:22-bookworm-slim AS runtime
RUN apt-get update \
  && apt-get install -y --no-install-recommends dumb-init ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --system --gid 10001 citizen \
  && useradd --system --uid 10001 --gid citizen --home-dir /app --shell /usr/sbin/nologin citizen

WORKDIR /app
ENV NODE_ENV=production
ENV NODE_OPTIONS="--disable-proto=delete"

COPY --from=build --chown=citizen:citizen /app/package.json /app/package-lock.json ./
COPY --from=build --chown=citizen:citizen /app/service/package.json service/package.json
COPY --from=build --chown=citizen:citizen /app/node_modules node_modules
COPY --from=build --chown=citizen:citizen /app/service/dist service/dist
COPY --chown=citizen:citizen service/db/schema.sql service/db/schema.sql
COPY --chown=citizen:citizen service/config service/config
COPY --chown=citizen:citizen service/data service/data

USER citizen
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node","-e","fetch('http://127.0.0.1:4000/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

ENTRYPOINT ["/usr/bin/dumb-init", "--"]
CMD ["node", "service/dist/index.js"]