# OrbitFX

Gold and currencies from Stellar USDC, at the best price OrbitFX can find across Stellar and other chains.

| Part | What it does | State |
|---|---|---|
| **Swap** | Compares live mainnet prices from the Stellar DEX, NEAR Intents and LI.FI, and checks each one against the Reflector oracle | Prices are live. Live orders are switched off. Testnet swaps of demo assets go through our router contract |
| **Practice** | Leveraged EUR, gold, MXN, ARS and XLM trading on our own Soroban contracts | Runs on testnet with test money |
| **Pro** | Leveraged gold, silver, FX and metals on Hyperliquid's trade.xyz markets | Live prices, order book and cost estimates; no order can be placed |

Design: [docs/ARCHITECTURE-V2.md](docs/ARCHITECTURE-V2.md). Earlier plan for the practice exchange: [docs/PLAN.md](docs/PLAN.md).

### What is not finished
- No live swap can be signed or sent. Cross-chain routes have only been quoted, never settled.
- The testnet swap uses demo EURC, GOLD and CETES issued by OrbitFX, in pools we funded on the public Soroswap and Aquarius testnet deployments. They have no value.
- The router reaches Soroswap and Aquarius. It cannot use Stellar's classic order books, because contracts cannot call them, and it does not send anything to other chains.
- The contracts have not been audited.

## Swap
`GET /swap/quote?instrument=XAU&side=buy&amount=1000` asks every venue that can reach the asset at the same time and returns the routes, best first.

- **Ranking** is by the amount received after network fees, not the headline amount.
- **Price check.** A route more than 3% away from the Reflector price is blocked. Treasury tokens and PYUSD have no independent feed, so they are not checked, and the screen says so.
- **Failures.** A venue that fails or has no liquidity is listed with the reason; the others still answer.
- **Different tokens.** One instrument can arrive as different tokens on different chains (EURC on Stellar, EURC on Base, EURe on Gnosis). Every route shows its token and chain.
- **Limits.** Identical requests share one answer for 30 seconds. Without a key LI.FI allows 75 requests per two hours; set `LIFI_API_KEY` for more.

### Pro
`/pro` reads Hyperliquid's public API from the browser: price, chart, order book, trades and funding for gold, silver, platinum, copper, EUR, GBP and JPY. The order estimate walks the live book to give the average entry, price impact, venue fee and liquidation price, using the formulas in Hyperliquid's documentation ([`hyperliquid.ts`](packages/sdk/src/pro/hyperliquid.ts)). It assumes a new account with no fee discount and isolated margin. There is no order code: trading, deposits from Stellar and withdrawals are not built.

### Swap router contract
[`packages/contracts/swap-router`](packages/contracts/swap-router/src/lib.rs), on testnet at [`CDNAHRLR…HD5RB`](https://stellar.expert/explorer/testnet/contract/CDNAHRLR53K6TBZCSJJOI4VG2ECRHFSBDOPWF4B5XQ4C5SI2WNFHD5RB). It splits an order over Soroswap and Aquarius and reverts the whole swap unless every rule holds:

- the user gets at least the minimum they signed for, measured from token balances and not from what a venue reports,
- the result is no more than 3% below the Reflector price. Without a fresh price (weekends for gold and FX, or a token with no feed) the user must opt in, and the event records that the swap was unchecked,
- all input is spent and nothing stays in the contract.

A first purchase needs one signature: the contract adds the missing trustline in the same call (CAP-73, Protocol 26). Each swap emits an event with the amount in and out per venue. The admin can list tokens and pause; it cannot move funds, change venues or upgrade the contract.

```bash
scripts/deploy-router.sh                      # after deploy-testnet.sh and arb:demo
pnpm --filter @orbitfx/keeper relayer         # fresh oracle prices, in another terminal
pnpm --filter @orbitfx/keeper router:demo     # pools, a split buy from a new account, two refused swaps, a sale
```
`router:demo` also moves the demo pools back to the live price. Run it again before a demo. Transaction hashes are in [`deployments/testnet.json`](deployments/testnet.json) under `router`.

Assets: gold, EUR, GBP, JPY, MXN, BRL, CETES, USTRY, PYUSD and XLM ([`packages/sdk/src/swap/instruments.ts`](packages/sdk/src/swap/instruments.ts)).

## Layout (Turborepo)
- `packages/contracts`: Soroban contracts (Rust)
- `packages/sdk`: shared market and swap config, quote ranking, contract client
- `apps/keeper`: order executor, liquidator, testnet price relayer, arbitrage scanner
- `apps/api`: swap quotes, indexer and REST/WebSocket API
- `apps/web`: Next.js app

## Contracts
Soroban crates in `packages/contracts`:

| Crate | What it does |
|---|---|
| `fx-math` | fixed-point math (14-decimal prices, 7-decimal USDC), rounding always in the vault's favour, SEP-40 types |
| `test-oracle` | Reflector-compatible oracle we write to (tests, and the testnet price relayer) |
| `oracle-adapter` | one safe price per market: staleness, future timestamps, cross-feed deviation, weekend FX close, `quote_after` |
| `exchange` | USDC vault (LP shares, cooldown withdrawals), two-step orders, positions, borrow + funding fees, liquidations, TP/SL |
| `swap-router` | splits a swap over Soroswap and Aquarius, enforces the minimum received and an oracle floor |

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
`apps/web` is the app (Next.js 15, React 19, TradingView Lightweight Charts, Stellar Wallets Kit).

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
| `/swap` | live route comparison for ten assets in both directions, and a testnet swap signed in the wallet |
| `/trade/[market]` | market header, oracle-round candles with your entry / liq / TP / SL lines, fills and oracle-round tape, order ticket (collateral, leverage bounded by the market, slippage, TP/SL, fee and liquidation preview), positions / orders / history with close, TP/SL edit and cancel-after-expiry |
| `/vault` | NAV, share price, utilisation, APR estimate, exposure by market, deposit, cooldown withdrawals |
| `/arb` | read-only mainnet loop scan, atomic loop execution and take-delivery (USDC → EURC / GOLD / CETES) on testnet |

- **Wallets:** Varial (formerly Freighter), xBull, Albedo, LOBSTR, Hana and Rabet through Stellar Wallets Kit. A banner appears if the wallet is not on testnet. The wallet menu walks a new account through test XLM (friendbot), the test-USDC trustline and test USDC (the API's `POST /faucet` if present, otherwise a swap on the testnet DEX).
- **Transactions:** every write is simulated first, signed in the wallet, then followed with a toast that ends in a stellar.expert link or a plain-language error mapped from the contract error code.
- **Venue interface:** the UI talks to `lib/venue/types.ts`, not to the contract. `lib/venue/soroban.tsx` is the OrbitFX exchange (fills at the next oracle round); another venue (for example an order book with instant fills) plugs in by implementing the same interface.
- **Env:** see `apps/web/.env.example` (`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_DATA_SOURCE`, `NEXT_PUBLIC_RPC_URL`).

## Backend
Three services, all TypeScript (`apps/keeper`, `apps/api`, shared code in `packages/sdk`). Every write goes to **testnet**; mainnet is only read (Reflector prices and Horizon order books).

| Service | What it does |
|---|---|
| price relayer | copies each live mainnet Reflector round (EUR, XAU, MXN, ARS, XLM) into the testnet oracle within ~40 s and logs whether every value matches mainnet |
| keeper | fills orders and close requests at the first oracle round after the request, liquidates, fires TP/SL, earns the execution fee; spreads work over channel accounts, idempotent, retries with backoff |
| API (`:4000`) | indexes exchange events into SQLite; REST + WebSocket (below) |
| arb scanner | read-only scan of mainnet USDC → X → … → USDC loops (XLM, EURC, PYUSD, CETES, USTRY, ARS, GOLD, AQUA): net return after fees and the largest size that stays profitable |

```bash
pnpm install
scripts/setup-actors.sh                       # once: keeper channels, bots, faucet (keys stay in the stellar CLI keystore)
pnpm dev                                      # relayer + keeper + API (+ web)
pnpm --filter @orbitfx/keeper bots            # labelled bot traders + bot LP (see below)
```

Checks you can run against testnet while `pnpm dev` is up:
```bash
pnpm --filter @orbitfx/keeper verify:prices          # testnet rounds == mainnet Reflector rounds
pnpm --filter @orbitfx/keeper checkpoint:orders 100  # 100 orders: each fills at the first round after it, then closes
pnpm --filter @orbitfx/keeper reconcile              # USDC held == vault + collateral + escrow + fees
pnpm --filter @orbitfx/keeper soak:report <ledger>   # activity, stuck orders, bad debt, reconciliation since a ledger
pnpm --filter @orbitfx/api verify:candles            # API candles == oracle rounds read from chain
pnpm --filter @orbitfx/api watch:ws                  # live price / trade pushes
pnpm --filter @orbitfx/keeper arb:scan               # mainnet loop scan (read-only)
pnpm --filter @orbitfx/keeper arb:demo               # testnet: atomic loop + take delivery on labelled demo books
```

API: `GET /swap/quote /health /markets /prices/:market /candles/:market?tf=5m|15m|1h|4h|1d /positions/:address /orders/:address /trades /vault /arb /bots`, `POST /faucet {"address":"G…"}` (testnet USDC, needs the trustline, once per hour per address and IP), WebSocket `/ws` (`price`, `trade`). Market, order, position and trade rows carry a `venue` field so another venue can be indexed beside the Soroban exchange. Amounts are strings in contract units (prices 14 decimals, USDC 7).

**Bots.** The testnet deployment has activity from scripted bots, not users: four bot traders (`bot-1 momentum`, `bot-2 contrarian`, `bot-3 random swing`, `bot-4 high leverage`) and a bot LP, trading test USDC against the live relayed prices. Their addresses are in [`deployments/testnet.json`](deployments/testnet.json) (`bots`) and at `GET /bots`; every log line they write is tagged `bots.*`.

**Testnet fees.** Soroban resource fees on testnet are currently high (a fill costs roughly 15–60 test XLM) and the keeper also pays the bots' fees, so `pnpm --filter @orbitfx/keeper topup` merges friendbot-funded throwaway accounts into the keeper before long runs.
