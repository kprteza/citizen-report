FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY service/package.json service/
RUN npm ci -w service
COPY mobile/src/regions mobile/src/regions
COPY service service/
RUN npm run build:regions -w service
RUN npm run build -w service

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY service/package.json service/
RUN npm ci -w service --omit=dev
COPY --from=build /app/service/dist service/dist
COPY service/db/schema.sql service/db/schema.sql
COPY service/config service/config
COPY service/data service/data
EXPOSE 4000
CMD ["node", "service/dist/index.js"]
