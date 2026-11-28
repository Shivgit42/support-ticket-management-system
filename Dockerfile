FROM node:24-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*

FROM base AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json

FROM manifests AS build-deps
RUN npm ci --no-audit

FROM build-deps AS api-build
COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN npm run build -w @relay/api

FROM api-build AS migrate
WORKDIR /app/apps/api
USER node
CMD ["/app/node_modules/.bin/prisma", "migrate", "deploy"]

FROM manifests AS api-deps
RUN npm ci --omit=dev --omit=peer --workspace=@relay/api --no-audit

FROM base AS api
WORKDIR /app/apps/api
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000
COPY --from=api-deps /app/node_modules /app/node_modules
COPY --from=api-build /app/apps/api/dist ./dist
USER node
EXPOSE 4000
CMD ["node", "dist/index.js"]

FROM build-deps AS web-build
ARG API_ORIGIN=http://api:4000
ENV API_ORIGIN=$API_ORIGIN NEXT_STANDALONE=true NEXT_TELEMETRY_DISABLED=1
COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY apps/web apps/web
RUN npm run build -w @relay/web

FROM node:24-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=web-build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
