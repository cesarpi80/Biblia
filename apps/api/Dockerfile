# syntax=docker/dockerfile:1
# API and background worker. Build from the repository root:
#   docker build -f apps/api/Dockerfile .
FROM node:22-bookworm-slim AS base
# Prisma's migration engine needs OpenSSL.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY packages/shared/package.json packages/shared/
COPY packages/ui-tokens/package.json packages/ui-tokens/
# The repository hoists every package for Expo; the image installs only the API's own.
ENV npm_config_node_linker=isolated

FROM base AS build
# The pnpm store lives in a build cache, never in the image.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm install --frozen-lockfile --store-dir /pnpm/store --filter @bibleapp/api...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
# Generating the client only reads the schema; this address is never contacted.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @bibleapp/api db:generate \
  && pnpm --filter @bibleapp/api build

FROM base AS runtime
ENV NODE_ENV=production
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm install --frozen-lockfile --prod --store-dir /pnpm/store --filter @bibleapp/api...
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/
COPY --from=build /app/apps/api/dist apps/api/dist
WORKDIR /app/apps/api
USER node
EXPOSE 4000
# deploy/docker-compose.yml runs the same image as API, worker and migrations
# (node node_modules/prisma/build/index.js migrate deploy).
CMD ["node", "dist/server.js"]
