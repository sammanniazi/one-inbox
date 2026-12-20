FROM node:24-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @one-inbox/shared --workspace @one-inbox/web --include-workspace-root
COPY packages/shared packages/shared
COPY apps/web apps/web
# API_URL is read when next.config builds the /api rewrite.
ARG API_URL=http://api:4000
ENV API_URL=$API_URL
RUN npm run build -w @one-inbox/shared && npm run build -w @one-inbox/web

FROM node:24-alpine
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static apps/web/.next/static
COPY --from=build /repo/apps/web/public apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
