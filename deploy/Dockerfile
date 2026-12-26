# One file for all images: docker build -f deploy/Dockerfile --target api .
# A tag can move, so each base image is named by its content too. Behind a proxy with
# its own certificate, add: --secret id=ca,src=<file>
FROM oven/bun:1.4.5-alpine@sha256:da816670775f4c2b4e990b6b1847cf5540dcdc721a42033dd331ce7a88ba6a3b AS bun
WORKDIR /app

FROM bun AS manifests
COPY . /all
# Only the lists of packages, so that a change in the code does not install them again.
RUN cd /all && find . -name package.json -o -name bun.lock -o -name bunfig.toml | cpio -pdm /app 2>/dev/null

FROM bun AS build-web
COPY --from=manifests /app .
RUN --mount=type=secret,id=ca NODE_EXTRA_CA_CERTS=/run/secrets/ca bun install --frozen-lockfile --ignore-scripts --filter @bugmata/web
COPY . .
# Pages outside the app, which the first steps link to. apps/web/README.md explains them.
ARG VITE_CHROME_STORE_URL VITE_FIREFOX_STORE_URL VITE_PRACTICE_URL
RUN cd apps/web && bun run build

FROM bun AS server-packages
COPY --from=manifests /app .
RUN --mount=type=secret,id=ca NODE_EXTRA_CA_CERTS=/run/secrets/ca bun install --frozen-lockfile --ignore-scripts --production --filter @bugmata/api

FROM bun AS server
ENV NODE_ENV=production
COPY --from=server-packages /app .
COPY LICENSE .
COPY packages/contract packages/contract
COPY apps/api apps/api
WORKDIR /app/apps/api
USER bun
# Which code this is, for the log and /api/v1/meta. Last, so that it changes no other layer.
ARG APP_COMMIT=unknown
ENV APP_COMMIT=$APP_COMMIT

FROM bun AS web
ENV NODE_ENV=production PORT=4600
COPY LICENSE .
COPY apps/web/server.ts apps/web/security-headers.ts apps/web/
COPY --from=build-web /app/apps/web/dist apps/web/dist
WORKDIR /app/apps/web
USER bun
EXPOSE 4600
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s CMD wget -qO /dev/null http://127.0.0.1:4600/
CMD ["bun", "server.ts"]

FROM server AS api
ENV PORT=4601
EXPOSE 4601
# It waits up to five minutes for the worker to bring the database up to date.
HEALTHCHECK --interval=10s --timeout=3s --start-period=300s --start-interval=2s CMD wget -qO /dev/null http://127.0.0.1:4601/api/health
CMD ["bun", "src/server.ts"]

# Brings the database up to date, forgets the owner's password and then works.
FROM server AS worker
HEALTHCHECK --interval=10s --timeout=3s --start-period=300s --start-interval=2s CMD pgrep -xf "bun src/worker.ts"
CMD ["sh", "-c", "bun src/db/migrate.ts && exec env -u DB_ADMIN_URL -u DB_APP_URL -u DB_BACKUP_URL bun src/worker.ts"]

# Backups need PostgreSQL's own tools, of the same version as the database.
FROM postgres:18-alpine@sha256:8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5 AS ops
ENV NODE_ENV=production
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY --from=server --chown=root:root /app /app
WORKDIR /app/apps/api
USER postgres
ARG APP_COMMIT=unknown
ENV APP_COMMIT=$APP_COMMIT
ENTRYPOINT ["bun", "src/ops/main.ts"]
CMD []
