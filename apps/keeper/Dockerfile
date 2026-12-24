# Both testnet relayers. Build from the repository root: docker build -f apps/keeper/Dockerfile .
FROM node:22-slim
RUN npm install --global pnpm@11.10.0
WORKDIR /app
# Owned by the user that runs it, so file permissions on the building computer do not matter.
COPY --chown=node:node . .
RUN pnpm install --frozen-lockfile --store-dir /tmp/store --filter @orbitfx/keeper... \
  && rm -rf /tmp/store /root/.cache /root/.local/share/pnpm \
  && mkdir -p apps/keeper/data && chown node:node apps/keeper/data
ENV NODE_ENV=production
USER node
WORKDIR /app/apps/keeper
# Started directly, so a stop signal reaches the relayers.
CMD ["node", "--import", "tsx", "src/main.ts"]
