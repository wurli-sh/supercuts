# syntax=docker/dockerfile:1
# Two-stage image (walrus shape, adapted to the monorepo): build stage installs the workspace and bundles the
# service into one ESM file; the run stage holds only that file, config/ and the pg runtime. No prover (D-29).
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
RUN pnpm install --frozen-lockfile --filter @supercuts/sellers...
COPY config config
COPY types types
COPY scripts/bundle.mjs scripts/
COPY sdk sdk
COPY services services
RUN cd services/sellers && node ../../scripts/bundle.mjs src/server.ts /out/server.js
RUN cp -r sdk/store/migrations /out/migrations && cp -r config /out/config

FROM node:24-bookworm-slim AS run
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/ ./
ENV SUPERCUTS_CONFIG_DIR=/app/config SUPERCUTS_MIGRATIONS_DIR=/app/migrations
EXPOSE 3000
USER node
CMD ["node", "server.js"]
