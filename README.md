# OrbitFX

FX and gold perpetuals on Stellar. Deposit USDC, go long or short EUR, gold, MXN, ARS or XLM, priced by Reflector. A USDC vault takes the other side of every trade.

Status and phases: [docs/PLAN.md](docs/PLAN.md)

## Layout (Turborepo)
- `packages/contracts`: Soroban contracts (Rust)
- `packages/sdk`: shared market config and contract client
- `apps/keeper`: order executor, liquidator, testnet price relayer, arbitrage scanner
- `apps/api`: indexer and REST/WebSocket API
- `apps/web`: Next.js trading terminal

## Contracts
```bash
cd packages/contracts
cargo test --workspace
stellar contract build
```
