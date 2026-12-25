# Both testnet relayers in one file without developer tools, so that the smallest machine is enough.
# Build from the repository root: docker build -f apps/keeper/Dockerfile .
FROM node:22-slim AS build
RUN npm install --global pnpm@11.10.0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter @overseas/keeper... && pnpm --filter @overseas/keeper bundle

FROM node:22-alpine
COPY --from=build --chown=node:node /app/apps/keeper/dist/main.mjs /app/main.mjs
RUN mkdir /data && chown node:node /data
ENV NODE_ENV=production RELAYER_DATA_DIR=/data
USER node
# Started directly, so a stop signal reaches the relayers. The heap limit leaves room for the rest of a 256 MB machine.
CMD ["node", "--max-old-space-size=128", "/app/main.mjs"]
