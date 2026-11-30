# syntax=docker/dockerfile:1
# One image for both Render services (D-7). The Render CLI cannot set a Dockerfile path or create a Blueprint, so
# both services build this root Dockerfile and pick their entry point at runtime with SERVICE=relayer|sellers
# (render.yaml declares the same). Build stage: install the workspace and bundle each service into one ESM file.
# Run stage: the two bundles, config/ and the migrations only. No prover in either bundle (D-29, enforced by bundle.mjs).
FROM node:24-bookworm-slim AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY sdk/core/package.json sdk/core/
COPY sdk/store/package.json sdk/store/
COPY sdk/shielded/package.json sdk/shielded/
COPY sdk/evm/package.json sdk/evm/
COPY sdk/hsp/package.json sdk/hsp/
COPY sdk/transport/package.json sdk/transport/
COPY sdk/coordinator/package.json sdk/coordinator/
COPY services/relayer/package.json services/relayer/
COPY services/sellers/package.json services/sellers/
RUN pnpm install --frozen-lockfile --filter @supercuts-seoul/relayer... --filter @supercuts-seoul/sellers...
COPY config config
COPY types types
COPY scripts/bundle.mjs scripts/
COPY sdk sdk
COPY services services
RUN cd services/relayer && node ../../scripts/bundle.mjs src/server.ts /out/relayer.js
RUN cd services/sellers && node ../../scripts/bundle.mjs src/server.ts /out/sellers.js
RUN cp -r sdk/store/migrations /out/migrations && cp -r config /out/config

FROM node:24-bookworm-slim AS run
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/ ./
ENV SUPERCUTS_CONFIG_DIR=/app/config SUPERCUTS_MIGRATIONS_DIR=/app/migrations
EXPOSE 3000
USER node
CMD ["sh", "-c", "case \"$SERVICE\" in relayer|sellers) exec node \"/app/$SERVICE.js\" ;; *) echo 'SERVICE must be relayer or sellers' >&2; exit 1 ;; esac"]
