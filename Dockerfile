FROM golang:1.27-alpine3.25 AS proxy-build
ENV CGO_ENABLED=0 GOTOOLCHAIN=local
WORKDIR /src
COPY deploy/caddy/go.mod deploy/caddy/go.sum ./
RUN go mod download && go mod verify
COPY deploy/caddy/main.go ./
RUN --network=none go build -trimpath -buildvcs=false -mod=readonly -o /out/caddy .

FROM alpine:3.25 AS proxy
ENV XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data
RUN apk upgrade --no-cache && apk add --no-cache ca-certificates
WORKDIR /srv
COPY --from=proxy-build /out/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
EXPOSE 80/tcp 443/tcp 443/udp
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]

FROM node:22-alpine3.25 AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json ./apps/server/
COPY apps/web/package.json ./apps/web/
COPY packages/core/package.json ./packages/core/

FROM manifests AS build
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY apps ./apps
COPY packages ./packages
RUN npm run build

FROM manifests AS dependencies
RUN npm ci --no-audit --no-fund --omit=dev --workspace @maze-duel/server --workspace @maze-duel/core

FROM node:22-alpine3.25 AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 MAZE_DB_PATH=/var/lib/maze-duel/maze-duel.sqlite
WORKDIR /app
RUN apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules && \
    rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg && \
    install -d -o node -g node -m 0700 /var/lib/maze-duel /backups && \
    touch /var/lib/maze-duel/.keep /backups/.keep
COPY --from=dependencies /app ./
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/apps/server/src ./apps/server/src
COPY --from=build /app/apps/server/migrations ./apps/server/migrations
COPY --from=build /app/packages/core/src ./packages/core/src
USER node
EXPOSE 3001
CMD ["node", "--import", "tsx", "apps/server/src/index.ts"]
