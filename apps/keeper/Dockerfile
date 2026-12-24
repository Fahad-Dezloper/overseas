# Both testnet relayers. Build from the repository root: docker build -f apps/keeper/Dockerfile .
FROM node:22-slim
RUN npm install --global pnpm@11.10.0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter @orbitfx/keeper... && mkdir -p apps/keeper/data && chown node:node apps/keeper/data
ENV NODE_ENV=production
USER node
WORKDIR /app/apps/keeper
# Started directly, so a stop signal reaches the relayers.
CMD ["node", "--import", "tsx", "src/main.ts"]
