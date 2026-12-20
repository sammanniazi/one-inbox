FROM node:24-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @one-inbox/shared --workspace @one-inbox/api --include-workspace-root
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY evals/cases.json evals/cases.json
RUN npm run build -w @one-inbox/shared && npm run build -w @one-inbox/api \
 && npm prune --omit=dev --workspace @one-inbox/shared --workspace @one-inbox/api --include-workspace-root

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo/package.json ./
COPY --from=build /repo/node_modules node_modules
COPY --from=build /repo/packages/shared packages/shared
COPY --from=build /repo/apps/api/package.json apps/api/
COPY --from=build /repo/apps/api/dist apps/api/dist
COPY --from=build /repo/apps/api/drizzle apps/api/drizzle
COPY --from=build /repo/evals/cases.json evals/cases.json
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
WORKDIR /repo/apps/api
EXPOSE 4000
# Migrations and the seed are idempotent, so every start brings the database up to date.
CMD ["sh", "-c", "node dist/db/migrate.js && node dist/db/seed.js && node dist/main.js"]
