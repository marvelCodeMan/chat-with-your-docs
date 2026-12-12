FROM node:26.15.0-slim AS base
ENV HUSKY=0
RUN npm install -g pnpm@10.34.10
WORKDIR /repo

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @chat/api build \
 && pnpm --filter @chat/api deploy --prod --legacy /out
# The embedding model is baked into the image (05 I12); the cache mount keeps rebuilds offline.
RUN --mount=type=cache,target=/model-cache \
    pnpm --filter @chat/api fetch-model /model-cache \
 && cp -r /model-cache /models

FROM node:26.15.0-slim AS runtime
ENV NODE_ENV=production
ENV EMBEDDING_CACHE_DIR=/app/models
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /models ./models
COPY apps/api/migrations ./migrations
USER node
EXPOSE 4000
CMD ["sh", "-c", "node dist/migrate.js && exec node dist/server.js"]
