# OrbitFX: build plan

**What it is:** a pro trading exchange for FX and gold on Stellar. Traders deposit USDC and go long or short on currencies and gold, with up to 25x leverage. Every price comes from Reflector, Stellar's own oracle. A USDC liquidity vault takes the other side of every trade, and anyone can deposit into it to earn the trading fees. Ostium (Arbitrum) and gTrade use the same model.

**Hackathon deadline:** Dec 29, 2026, 20:00 UTC. Today is Dec 22, so we have 7 days.
**Rule:** one phase at a time. Every phase ends at a **checkpoint**, and we don't start the next phase until that checkpoint passes.
**Network:** testnet only, with no real money. Live mainnet prices are copied to testnet, so the demo trades real market prices.

---

## Markets in v1
Rule: a market is listed only if the asset trades as a live token on Stellar **and** Reflector publishes a live mainnet price for it. Both were checked by reading the oracle contracts on Dec 22.

| Market | Price feed (Reflector, mainnet) | Second feed for cross-checking | Stellar token | Max leverage |
|---|---|---|---|---|
| XLM/USD | CEX feed `XLM` | — | XLM | 10x |
| EUR/USD | FX feed `EUR` | DEX feed: EURC | EURC (Circle) | 25x |
| XAU/USD (gold) | FX feed `XAU` | — | GOLD / XAU tokens | 20x |
| USD/MXN | FX feed `MXN` | — | CETES (Etherfuse) | 10x |
| USD/ARS | FX feed `ARS` | DEX feed: ARS | ARS (Anclap) | 3x |

**Left out for now:**
- CHF and AUD: XCHF and AUDD trade, but only the thin DEX feed prices them, which is too easy to manipulate.
- JPY, GBP, INR: Reflector prices them, but no traded token exists on Stellar.

Oracle contract IDs:
- FX: `CBKGPW…MCJZC`
- CEX: `CAFJZQ…34DLN`
- DEX: `CALI2B…PLE6M`

The full IDs are in `packages/sdk/src/markets.ts`.

---

## Architecture (Turborepo)
```
orbitfx/
├─ packages/contracts   Rust / Soroban
│   ├─ fx-math          fixed-point math, rounding in the vault's favour, SEP-40 types
│   ├─ test-oracle      Reflector-compatible oracle we write to (tests + testnet)
│   ├─ oracle-adapter   one safe price per market
│   └─ exchange         USDC vault + positions + orders + liquidations
├─ packages/sdk         shared market config + typed contract client
├─ apps/keeper          order executor, liquidator, testnet price relayer, arbitrage scanner
├─ apps/api             event indexer + REST/WebSocket API
├─ apps/web             Next.js pro trading terminal (built last)
├─ docs/                plan, research
└─ pitch/               pitch deck
```

### What the research changed (docs/research/MARKET.md)
- **Lead with gold and emerging-market currencies (ARS, MXN).** Gold is the biggest on-chain real-world-asset trading market ($573.7B in 8 months). FX majors fell to about 0.1% of volume, because traders go where the price moves.
- **Price security is the whole business.** Ostium lost $23.75M from its vault in July 2026 through faked prices from its off-chain price service. Our keeper can only *trigger* a fill; the price is read on-chain from Reflector and cross-checked against a second feed.

### The core engineering problem, and how we solve it
Reflector publishes a new price every **5 minutes**. If orders filled at the price already on screen, a trader who sees a move on another exchange could jump in before the next update and drain the vault.

The fix has four parts:
1. **Two-step orders.** The trader places an order and the contract records the time. A keeper fills it at the **first price published after** that time (`quote_after`), so nobody can see the fill price in advance.
2. **Cross-checks.** A second feed must agree with the main one (EUR vs the EURC price on Stellar's DEX). Stale prices and prices timestamped in the future are refused.
3. **Moderate leverage, open-interest caps and skew fees.** These limit how much the vault can lose on any one market.
4. **Weekend close.** FX and gold markets are closed from Friday 21:00 UTC to Sunday 21:00 UTC, when the real FX market is shut.

---

## How it uses Stellar
| Stellar piece | How we use it |
|---|---|
| Soroban smart contracts | the whole exchange |
| Reflector oracles (SEP-40): FX, CEX and DEX feeds | every price, plus cross-checks |
| USDC (Circle, native on Stellar, SEP-41 token) | margin, profit and loss, vault deposits |
| Stellar DEX + path payments | "take delivery": close a position and receive real EURC, gold or CETES in one atomic step; also the cross-currency arbitrage scanner (below) |
| Smart accounts + passkeys (secp256r1) | sign in with Face ID, no seed phrase |
| Fee-bump transactions | users pay no XLM; the keeper sponsors fees |
| Blend | idle vault USDC earns lending yield (Phase 3) |
| Circle CCTP / LayerZero | deposit USDC from Ethereum, Base or Solana straight into the vault (Phase 3) |
| SEP-24 cash-out providers (MoneyGram) | link out for cash in and cash out (Phase 3) |
| Events + RPC | indexer, charts, trade history |

### Feature: cross-currency arbitrage scanner
This is your friend's Binance idea. Convert USDC → currency A → currency B → back to USDC, and sometimes you end up with more than you started.

On Stellar, a **path payment does the whole loop in one atomic transaction**. Either every step fills at the quoted prices or nothing happens, so there's no risk of being stuck halfway, which is the usual danger on a centralised exchange.

The keeper scans Horizon's path finder for USDC→…→USDC loops that return more than they cost. The terminal shows them, and one click executes the loop.

**Honest caveat:** the big 2–5% gaps on Binance usually come from capital-controlled currencies (ARS, NGN, TRY) traded peer-to-peer. On Stellar the gaps exist because order books are thin, so the profitable size will be small. We show what's real.

---

## Phase 1: smart contracts (Dec 22–24)
| Step | Work | Checkpoint |
|---|---|---|
| **1.1** ✅ | Turborepo scaffold; `fx-math` (rounding against the trader, overflow-safe) | 5 tests pass |
| **1.2** ✅ | `test-oracle` (Reflector-compatible) + `oracle-adapter`: normalising, staleness, future timestamps, cross-feed deviation, weekend close, `quote_after` | 14 tests pass; WASM builds |
| **1.3** ✅ | `exchange` vault: USDC deposits and withdrawals, LP shares, withdrawal cooldown, share price = assets − traders' unrealised PnL | tests: deposit, withdraw, cooldown, share math with profit and loss, first-depositor attack blocked |
| **1.4** ✅ | Markets and admin: per-market config (fees, max leverage, open-interest caps, min collateral), roles (admin, keeper), pause | tests: only admin, bad config rejected, pause blocks trading |
| **1.5** ✅ | Orders → positions: `request_open` (collateral pulled, time recorded) → keeper `execute` at `quote_after`; slippage limit; cancel after timeout; close; PnL settled against the vault | tests: long/short profit and loss, slippage refusal, cancel refund, can't fill at the visible price |
| **1.6** ✅ | Fees: open/close fee, hourly borrow fee, funding between longs and shorts based on skew, price impact by skew, open-interest caps | tests: fee accrual over time, funding signs, caps enforced |
| **1.7** ✅ | Liquidations + take-profit / stop-loss / limit orders executed by the keeper; liquidation reward | tests: liquidate when margin < maintenance, never when healthy; TP/SL trigger correctly |
| **1.8** ✅ | Hardening: property tests (vault never pays out more than it holds, conservation of USDC), events for the indexer, storage TTL upkeep, resource-budget checks | `cargo test` all green; clippy clean |
| **Phase 1 checkpoint** ✅ (Dec 22: 74 tests, clippy clean, 32 testnet transactions recorded in `deployments/testnet.json`) | Deploy to testnet (test USDC, test-oracle, adapter, exchange). A scripted run with the `stellar` CLI: deposit → open → price moves → close → liquidate | Every step succeeds on testnet; transaction hashes recorded |

## Phase 2: backend (Dec 24–26)
Notes carried over from Phase 1:
- Rates use `RATE_SCALE` = 1e18.
- Exchange error codes start at 100; adapter errors are 1–9 (`NotYet` = 7, `Stale` = 3).
- The relayer must keep every market's price fresh, because vault deposits and withdrawals revert on a stale market that has open positions.
- Not built yet: limit orders and price impact by skew.
| Step | Work | Checkpoint |
|---|---|---|
| 2.1 | **Price relayer:** every 5 min, read live Reflector mainnet prices (read-only) and write them to our testnet oracle | testnet prices match mainnet over 1 hour |
| 2.2 | **Keeper:** fill orders, liquidate, run TP/SL; fee-bump so users need no XLM; retries | 100 scripted orders all filled at the correct round |
| 2.3 | **Indexer + API:** contract events → database; REST + WebSocket for markets, candles, positions, trades, vault stats | API serves live data; candles match oracle history |
| 2.4 | **Arbitrage scanner + take delivery:** Horizon path finding for USDC loops; close a position into EURC, gold or CETES via path payment | real mainnet loops listed (read-only); delivery works on testnet |
| 2.5 | **Market activity:** bot traders and an LP on testnet so the market looks and behaves live | 24h of bot trading with no stuck orders or bad debt |
| **Phase 2 checkpoint** | Everything runs together for 24h on testnet | vault accounting reconciles to the last stroop |

## Phase 3: Stellar integrations (Dec 26–27)
- 3.1 Passkey smart wallet (OpenZeppelin smart account) and Freighter support
- 3.2 Idle vault USDC lent to Blend, with a cap on how much
- 3.3 Cross-chain USDC deposit path (CCTP) documented and demoed
- 3.4 SEP-24 cash-out link (MoneyGram)
- **Checkpoint:** each integration demoed end to end on testnet, or clearly marked as a design

## Phase 4: frontend, the pro terminal (Dec 27–28)
- Trading screen: chart (TradingView Lightweight Charts) built from oracle rounds, order ticket (market, limit, TP/SL, leverage slider), positions, orders and history, liquidation price, funding and borrow rates
- Vault page: deposit, withdraw, share price, APR, open interest by market
- Arbitrage page: live loops with one-click execute
- Pages that adapt to mobile; light and dark themes
- **Checkpoint:** a full demo flow runs in the browser against testnet

## Phase 5: pitch and submission (Dec 28–29)
- Pitch deck (`pitch/`):
  - problem: Stellar has the money but not the volume;
  - market size: FX is the world's largest market;
  - proof: brokers and on-chain FX exchanges that make money;
  - why Stellar;
  - product demo;
  - business model;
  - traction plan;
  - roadmap.
- 3-minute demo video, README, DoraHacks submission
- **Checkpoint:** submitted before Dec 29, 20:00 UTC

---

## Business model (detail goes in the deck)
- **Trading fees:** open/close fee of a few basis points, split between the vault's depositors and the protocol.
- **Borrow and funding fees** on open positions.
- **Liquidation fees.**
- **Protocol share** of the vault's earnings.

Proof that this business works: retail FX/CFD brokers (Plus500, IG, CMC, eToro) and on-chain FX/gold exchanges (Ostium, gTrade). Verified numbers go in `docs/research/MARKET.md`.

## Risks we accept and state openly
- **Legal:** leveraged FX for ordinary users is regulated in most countries and restricted for Indian residents. Hackathon = testnet. Any real-money launch needs legal advice first.
- **5-minute prices:** handled with two-step orders and caps (above), not eliminated.
- **Vault can lose money** when traders win. Mitigated by caps, skew fees and per-market limits.
- **Thin real liquidity on Stellar:** that's the problem this product exists to solve, but day-1 volume will be ours and the bots'.

## Tooling notes
- Rust 1.99.1, soroban-sdk 30.1.0, Stellar CLI 30.0.1, target `wasm32v1-none`.
- **A local hook blocks the `node` command in this workspace.** Contracts are built and tested with cargo. Running the TypeScript apps (`pnpm install`, `pnpm dev`) needs that hook allowed for this folder, or you run those commands yourself.
