# syntax=docker/dockerfile:1

FROM node:24-alpine AS builder

WORKDIR /app

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV npm_config_store_dir="/pnpm/store"

RUN corepack enable && corepack prepare pnpm@10.23.0 --activate

# Copia apenas os manifestos primeiro para maximizar cache de camadas
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile

# Copia o código-fonte do monorepo e gera os builds de web e api
COPY apps ./apps

RUN pnpm build

# Isola apenas as dependências de produção do @pingdock/api
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter=@pingdock/api --prod --legacy deploy /prod/api

# ------------------------------------------------------------------------------

FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Copia seletivamente apenas artefatos de runtime (sem src/, *.test.ts ou devDeps)
COPY --from=builder --chown=node:node /prod/api/package.json ./package.json
COPY --from=builder --chown=node:node /prod/api/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/apps/api/dist ./dist
COPY --from=builder --chown=node:node /app/apps/web/dist ./public

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/server.js"]