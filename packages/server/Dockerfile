# Build from the repository root:
#   docker build -f packages/server/Dockerfile -t teamusage .
# Same base image for build and runtime, so the native better-sqlite3 binary matches.
# The hosted service's image, with Litestream, is the stage `hosted`:
#   docker build -f packages/server/Dockerfile --target hosted -t teamusage:hosted .

FROM node:22-slim AS build
ENV CI=true
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@12.15.0 --activate
# Manifests first, so dependency installation is cached until they change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN pnpm install --frozen-lockfile
COPY packages/shared packages/shared
COPY packages/server packages/server
# tsup bundles the server (and shared); vite builds the dashboard into packages/server/web/dist.
RUN pnpm --filter @teamusage/server run build
# Production dependencies only (including the compiled better-sqlite3), without the rest of the workspace.
RUN pnpm --filter @teamusage/server deploy --prod --legacy /out

FROM node:22-slim AS runtime
ENV NODE_ENV=production \
    TEAMUSAGE_DATA_DIR=/data
WORKDIR /app/packages/server
COPY --from=build /out/node_modules ./node_modules
# "type": "module", so Node loads dist/*.js as ES modules by declaration, not by syntax detection.
COPY --from=build /repo/packages/server/package.json ./package.json
COPY packages/server/LICENSE.md ./LICENSE.md
COPY --from=build /repo/packages/server/dist ./dist
COPY --from=build /repo/packages/server/web/dist ./web/dist
RUN useradd --system --uid 10001 --user-group --no-create-home --shell /usr/sbin/nologin teamusage \
 && mkdir /data && chown teamusage:teamusage /data && chmod 700 /data \
 && ln -s /app/packages/server/dist/admin.js /usr/local/bin/teamusage-admin \
 && chmod 755 dist/admin.js dist/main.js
USER teamusage
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/main.js"]

# Litestream 0.5.18 for the image's architecture, checked against the release's checksums.txt. The architecture comes
# from dpkg, not TARGETARCH, which the classic builder does not set; it builds this stage even without a target. On
# another architecture the stage succeeds with a stand-in that says so and exits 1, so the default image still builds
# and a hosted image fails at its start.
FROM node:22-slim AS litestream
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
RUN case "$(dpkg --print-architecture)" in \
      amd64) arch=x86_64 sum=d3687b9fd0f2e9426bbd3da828429ff3f1dfc5c9b74d54fdf028e4ee510e7dea ;; \
      arm64) arch=arm64 sum=922a09e6a7ac67f2095571894dc6382e94e1dd4cdd9674883ddf1a8e74ab982d ;; \
      *) printf '#!/bin/sh\necho "no Litestream for this architecture" >&2\nexit 1\n' > /usr/local/bin/litestream \
         && chmod 755 /usr/local/bin/litestream && exit 0 ;; \
    esac \
 && curl -fsSL -o /tmp/litestream.tar.gz "https://github.com/benbjohnson/litestream/releases/download/v0.5.18/litestream-0.5.18-linux-$arch.tar.gz" \
 && echo "$sum  /tmp/litestream.tar.gz" | sha256sum -c - \
 && tar -xzf /tmp/litestream.tar.gz -C /usr/local/bin litestream

# The hosted service: the server runs under Litestream (hosted/start.sh), which copies the database to a bucket.
FROM runtime AS hosted
USER root
COPY --from=litestream /usr/local/bin/litestream /usr/local/bin/litestream
COPY packages/server/hosted/litestream.yml /etc/litestream.yml
COPY packages/server/hosted/start.sh ./hosted/start.sh
# chmod here, not COPY --chmod: the classic builder has no --chmod and builds this stage even without a target.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
 && chmod 755 hosted/start.sh
ENV TEAMUSAGE_LITESTREAM_CONFIG=/etc/litestream.yml
USER teamusage
CMD ["/app/packages/server/hosted/start.sh"]

# The default image, built when no target is given: the self-hosted server, without Litestream.
FROM runtime
