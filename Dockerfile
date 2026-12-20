# One image with the API and the web app, for hosts that offer a single free service
# (Hugging Face Spaces, Koyeb). Docker Compose and Render use apps/api/Dockerfile and apps/web/Dockerfile instead.
FROM node:24-alpine AS api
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

FROM node:24-alpine AS web
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @one-inbox/shared --workspace @one-inbox/web --include-workspace-root
COPY packages/shared packages/shared
COPY apps/web apps/web
# The /api proxy is fixed at build time: the API runs next to the web app in the same container.
ENV API_URL=http://127.0.0.1:4000
RUN npm run build -w @one-inbox/shared && npm run build -w @one-inbox/web

FROM node:24-alpine
ENV NODE_ENV=production PORT=7860 API_PORT=4000 ATTACHMENT_STORE=db
WORKDIR /repo
COPY --from=api /repo/package.json ./
COPY --from=api /repo/node_modules node_modules
COPY --from=api /repo/packages/shared packages/shared
COPY --from=api /repo/apps/api/package.json apps/api/
COPY --from=api /repo/apps/api/dist apps/api/dist
COPY --from=api /repo/apps/api/drizzle apps/api/drizzle
COPY --from=api /repo/evals/cases.json evals/cases.json
COPY --from=web /repo/apps/web/.next/standalone /web
COPY --from=web /repo/apps/web/.next/static /web/apps/web/.next/static
COPY --from=web /repo/apps/web/public /web/apps/web/public
COPY deploy/start.mjs /repo/start.mjs
USER node
EXPOSE 7860
CMD ["node", "/repo/start.mjs"]
