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
Four Soroban contracts in `packages/contracts`:

| Crate | What it does |
|---|---|
| `fx-math` | fixed-point math (14-decimal prices, 7-decimal USDC), rounding always in the vault's favour, SEP-40 types |
| `test-oracle` | Reflector-compatible oracle we write to (tests, and the testnet price relayer) |
| `oracle-adapter` | one safe price per market: staleness, future timestamps, cross-feed deviation, weekend FX close, `quote_after` |
| `exchange` | USDC vault (LP shares, cooldown withdrawals), two-step orders, positions, borrow + funding fees, liquidations, TP/SL |

How the exchange stays safe with 5-minute oracle rounds:
- **Two-step orders.** `request_open` escrows collateral and records the time; anyone can call `execute_open`, which fills at the first oracle round *after* the request. Nobody can see the fill price in advance, so the executor is permissionless. Slippage, a closed market or a pause refund the order instead of leaving it stuck.
- **Solvent by construction.** Each position's profit is capped (900% of collateral by default) and that cap is reserved in the vault; new positions and LP withdrawals can't eat into the reserve.
- **Exact vault valuation.** Share price = vault assets − traders' unrealised PnL, computed per market side from total size and Σ size/entry, with losses counted only up to collateral. A virtual share offset blocks the first-depositor attack.
- **Fees.** Open/close fee (protocol share configurable), a borrow fee that scales with open-interest utilisation, and skew-based funding (the bigger side pays the smaller side; the difference goes to the vault).
- **Liquidations and TP/SL** are permissionless and use the latest oracle round; TP/SL only trigger on rounds published after they were set.

```bash
cd packages/contracts
cargo test --workspace        # unit, integration and randomised invariant tests
cargo clippy --workspace --all-targets -- -D warnings
stellar contract build        # then `cargo test -p exchange budget -- --nocapture` prints resource use
```

### Testnet
```bash
scripts/deploy-testnet.sh     # identities (friendbot), test USDC + SAC, oracle, adapter, exchange, 5 markets
scripts/e2e-testnet.sh        # oracle round → LP deposit → 20x EUR long → close → gold long → liquidation
```
Contract IDs and every transaction hash are in [`deployments/testnet.json`](deployments/testnet.json). Exchange: [`CBXSGNC6…C3YSD`](https://stellar.expert/explorer/testnet/contract/CBXSGNC6BZUPBGCLU63BAEEBXPXQHYJ7WH4CBL34WMUU7DBIUPAC3YSD).

## Frontend
`apps/web` is the trading terminal (Next.js 15, React 19, TradingView Lightweight Charts, Stellar Wallets Kit).

```bash
pnpm install
pnpm --filter @orbitfx/api dev          # REST + WebSocket on :4000 (prices, candles, positions, vault, arb)
pnpm --filter @orbitfx/web dev          # http://localhost:3000
# no backend? run on generated demo data:
NEXT_PUBLIC_DATA_SOURCE=mock pnpm --filter @orbitfx/web dev
```

| Page | What it does |
|---|---|
| `/` | live markets table (price, 24h, sparkline, OI, funding, session), why Stellar, testnet and bot disclosure |
| `/trade/[market]` | market header, oracle-round candles with your entry / liq / TP / SL lines, fills and oracle-round tape, order ticket (collateral, leverage bounded by the market, slippage, TP/SL, fee and liquidation preview), positions / orders / history with close, TP/SL edit and cancel-after-expiry |
| `/vault` | NAV, share price, utilisation, APR estimate, exposure by market, deposit, cooldown withdrawals |
| `/arb` | read-only mainnet loop scan, atomic loop execution and take-delivery (USDC → EURC / GOLD / CETES) on testnet |

- **Wallets:** Varial (formerly Freighter), xBull, Albedo, LOBSTR, Hana and Rabet through Stellar Wallets Kit. A banner appears if the wallet is not on testnet. The wallet menu walks a new account through test XLM (friendbot), the test-USDC trustline and test USDC (the API's `POST /faucet` if present, otherwise a swap on the testnet DEX).
- **Transactions:** every write is simulated first, signed in the wallet, then followed with a toast that ends in a stellar.expert link or a plain-language error mapped from the contract error code.
- **Venue interface:** the UI talks to `lib/venue/types.ts`, not to the contract. `lib/venue/soroban.tsx` is the OrbitFX exchange (fills at the next oracle round); another venue (for example an order book with instant fills) plugs in by implementing the same interface.
- **Env:** see `apps/web/.env.example` (`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_DATA_SOURCE`, `NEXT_PUBLIC_RPC_URL`).
