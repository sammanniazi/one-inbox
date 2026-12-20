# One image with the API and the web app, for hosts that offer a single free service
# (Railway trial, Hugging Face Spaces, Koyeb). Docker Compose and Render use apps/api/Dockerfile and apps/web/Dockerfile.
# One build stage, one step after another: free build machines run out of memory building both apps in parallel.
FROM node:24-alpine AS build
WORKDIR /repo
ENV NODE_OPTIONS=--max-old-space-size=1024 NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @one-inbox/shared --workspace @one-inbox/api --workspace @one-inbox/web --include-workspace-root
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY apps/web apps/web
COPY evals/cases.json evals/cases.json
RUN npm run build -w @one-inbox/shared
RUN npm run build -w @one-inbox/api
# The /api proxy is fixed at build time: the API runs next to the web app in the same container.
RUN API_URL=http://127.0.0.1:4000 npm run build -w @one-inbox/web
# The web app's standalone output carries its own node_modules, so the rest can drop dev and web-only packages.
RUN mv apps/web/.next/standalone /web \
 && mv apps/web/.next/static /web/apps/web/.next/static \
 && if [ -d apps/web/public ]; then cp -r apps/web/public /web/apps/web/public; fi \
 && npm prune --omit=dev --workspace @one-inbox/shared --workspace @one-inbox/api --include-workspace-root

FROM node:24-alpine
ENV NODE_ENV=production PORT=7860 API_PORT=4000 ATTACHMENT_STORE=db
WORKDIR /repo
COPY --from=build /repo/package.json ./
COPY --from=build /repo/node_modules node_modules
COPY --from=build /repo/packages/shared packages/shared
COPY --from=build /repo/apps/api/package.json apps/api/
COPY --from=build /repo/apps/api/dist apps/api/dist
COPY --from=build /repo/apps/api/drizzle apps/api/drizzle
COPY --from=build /repo/evals/cases.json evals/cases.json
COPY --from=build /web /web
COPY deploy/start.mjs /repo/start.mjs
USER node
EXPOSE 7860
CMD ["node", "/repo/start.mjs"]
