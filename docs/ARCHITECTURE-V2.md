# OrbitFX v2: architecture proposal

> A spot-only design is proposed to replace Pro and Practice: [SPOT-DESIGN.md](SPOT-DESIGN.md).

Status: **approved 22 December 2026**. Swap is built first. Quotes are dated snapshots, not guarantees. No cross-chain transfer or live trade has been executed.

## What it is

Trade gold and currencies from a Stellar wallet, at the best price available across Stellar and other chains. OrbitFX routes orders to liquidity that already exists. It holds no vault for live trading and never takes the other side of a trade.

## Modes

| Mode | What the user does | Where it fills | State |
|---|---|---|---|
| Swap | Turns Stellar USDC into gold, euros or another asset | Stellar DEX, NEAR Intents, LI.FI | Live quotes, screen and testnet route contract built; live orders off |
| Pro | Goes long or short with leverage | Hyperliquid (trade.xyz markets) | Live prices and order estimates built; trading not built |
| Practice | Same Pro screens with test money | OrbitFX contracts on Stellar testnet | Contracts deployed; screens built |

## Swap

1. The user enters an amount. The quote service asks every venue at once and ranks by amount received after known fees.
2. The user sees every route with its price, time, fee and number of signatures, then picks one or accepts the best.
3. The user signs on Stellar. For swaps on Stellar, a route contract enforces the minimum received and an oracle floor, and records the route. It uses Soroswap and Aquarius: contracts cannot call the classic order books.
4. The app tracks the transfer until it arrives or is refunded.

Measured from Stellar USDC on 22 December:

| Asset | Size | NEAR Intents | LI.FI |
|---|---|---|---|
| Gold (XAUT) | $1K | 0.279016, 34s | 0.278972, 29s |
| Gold (XAUT) | $10K | 2.790495, 34s | 2.792694, 180s |
| Gold (XAUT) | $100K | no liquidity | 27.9103 |

Different venues win at different sizes, which is the reason to aggregate. Selling $10K of XAUT back through NEAR Intents cost about 0.8% against the Hyperliquid gold price.

Open points:
- XAUT arrives at an Ethereum address, and selling it needs that address to sign. Version 1 asks for the user's own address.
- Larger LI.FI routes are two steps (bridge, then swap) and probably need a second signature and gas.
- LI.FI does not support Stellar contract wallets as senders.

## Pro

Target design, "return-only account":

1. The browser creates a key that can trade but not withdraw.
2. The user signs one Stellar transaction. A Soroban router burns USDC through Circle CCTP to a contract account whose address is derived from the user's Stellar address and the trading key.
3. The account is deployed on HyperEVM, registers the trading key, and trades on Hyperliquid.
4. On exit, the account can send funds only to that Stellar address. A relayer submits the final Stellar mint and cannot redirect it.

Fallback design: a normal EVM key created for the user in the browser. Faster to build, but a malicious site or stolen key can take everything.

Rejected: OrbitFX opening hedges from its own account. It needs capital for every open position and makes OrbitFX the counterparty.

Checked read-only on 23 December:

- Contract accounts already trade these markets through separate trading keys. In a sample of 87 accounts from recent trades, two have contract code, open trade.xyz positions and registered keys: `0xf99ac94e1630a28d4cb8d340efe16303933db63b` and `0x47472cd62c99b8b5ce7e84e733515133e9aec0bd`.
- A trading key can move collateral only within the same account (`agentSendAsset` requires the destination to equal the source).
- CCTP from HyperEVM to Stellar is enabled: `remoteTokenMessengers(27)` is set on both mainnet and testnet.

Limits:

- "Return-only" does not mean "safe if the key is stolen". A stolen key cannot withdraw, but it can lose the balance through bad trades.
- The trading half cannot be tested for free. Circle documents that testnet deposits to HyperCore fail silently for an address with no mainnet state, and a new contract account has none. A full test needs a small mainnet deposit.
- The rest can be tested on testnet: deposit from Stellar, and an exit that pays only the original Stellar address.

Still unproven: moving USDC out of HyperCore from our own contract, activation of a fresh account, and builder fees on these markets.

## What can honestly be claimed

| Claim | Supportable wording |
|---|---|
| Instant | Orders on a funded account usually fill in under a second. Funding is estimated at 20 to 45 seconds. |
| Near-zero fees | True of Stellar network fees. Bridging costs about $0.24, plus venue fees. |
| No upfront liquidity | True for trading. A small balance for network fees is needed. |
| Best price | True for Swap across connected venues. Pro compares prices but executes on Hyperliquid. |
| First | Do not claim. near.com reportedly offers Hyperliquid perps funded from many chains; Parallax and Atlas overlap in part. |

## Venues

- **Integrate:** Stellar DEX, NEAR Intents, LI.FI, Circle CCTP, Hyperliquid, Reflector (independent reference price).
- **Compare prices only:** Lighter.
- **Leave out:** Backpack (no Stellar deposits; broker approval needed), Sunrise (private API; no Stellar link found), Jupiter (no gold or FX perps; spot needs a Solana signer), Titan (Solana only), Rango (its Stellar quotes came through NEAR), VOOI and LI.FI Perps (API not open), Ranger (wound down).

## Interface

Follow Jupiter's structure with OrbitFX's own brand: left navigation (Swap, Pro, Practice, Arbitrage, Portfolio), a single buy/sell card on Swap with the route comparison under it, and on Pro a market list, chart, order form and positions table. One accent colour, no promotions or games. Every screen says whether it is live, quote-only or practice.

## Safety

- Real orders are off by default behind a server and client flag.
- Slippage limits, quote expiry and refund address on every route.
- A quote that differs from Reflector by more than a set limit is blocked.
- Contracts need an external audit before real funds.
- Real-money use by residents of India needs legal advice first. A venue not blocking a country does not make use lawful.

## Plan to 29 December

| Day | Work | Checkpoint |
|---|---|---|
| 23 | Finish backend; quote service for three venues | Live ranked quotes for gold and euro |
| 24 | Route contract on testnet | Swap completes on testnet; bad price is refused |
| 25 | Jupiter-style interface | Swap and Practice work with a real wallet on testnet |
| 26 | Pro live prices; return-only account written and tested locally | Decide: keep it, or show it as roadmap |
| 27 | Testnet CCTP transfer, failure handling, security pass | Transfer verified on both chains |
| 28 | README, deck, video, clean-machine test | Another person can run it |
| 29 | Buffer and submission before 20:00 UTC | Submitted |

Cut first if late: return-only account, then LI.FI execution (keep its quotes).
