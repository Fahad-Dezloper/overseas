# OrbitFX pitch deck outline (12 slides) and 3-minute demo script

**Rules for the deck:**
- Every number is sourced in `docs/research/MARKET.md` or `docs/research/SUBMISSIONS.md`.
- Anything marked *(assumption)* is our own model and must be labelled on the slide.
- Plain words. No "revolutionary", "next-gen" or "seamless".

---

## Slide 1: Title
**Message:** OrbitFX lets anyone trade gold and the world's currencies on Stellar, priced by Stellar's own oracle.
- Name and logo, plus the line: *FX and gold perpetuals. USDC margin. Reflector prices.*
- Live testnet app URL and GitHub URL
- Founder name, "Built for Stellar Hacks: Full Orbit, Dec 2026"

## Slide 2: The problem. Stellar has the money but not the trading
**Message:** Billions in assets sit on Stellar, but almost nothing trades.
- **$4.96B** of real-world assets on Stellar (rwa.xyz, read Dec 22, 2026)
- **$1.65M per day** of DEX volume across all of Stellar (DefiLlama), about **0.03%** of that asset value
- DeFi TVL **$177.3M** (DefiLlama)
- RedStone (Aug 2026): RWAs over $3B, but only ~$2M in the Blend pools that accept them (crypto.news)
- SDF's own 2026 strategy aims at "Liquidity depth" and a $1B target for network asset value growth (stellar.org/strategy)

## Slide 3: The opportunity. FX is the largest market in the world
**Message:** Currency trading is enormous, and the retail side alone is a trillion-dollar daily business.
- **$9.6T per day** of global FX trading, up 28% since 2022 (BIS Triennial Survey, Apr 2025)
- **~$1.3T per day** of retail CFD trading, about 14% of FX volume, up from 2.7% in 2020 (Finance Magnates, Feb 2026)
- On-chain RWA perpetuals: **$3.16T** traded in 8 months. **Gold is the largest market at $573.7B** (CoinMarketCap RWA Perps Report, Aug 2026)
- Traders go where prices move: FX majors fell from 34% to ~0.1% of on-chain RWA perp volume (same report)

## Slide 4: Proof the business works
**Message:** The broker model, where the house takes the other side, is one of the most profitable in finance, and it already works on-chain.
- Plus500 2025: revenue **$792.4M**, EBITDA **$348.1M** (~44% margin)
- IG Group 2025: revenue **£1,123.4M**; eToro 2025: net income **$216M**
- Ostium (Arbitrum, the same LP-vault model): raised **$27.8M** at ~$250M; **$29.0M** trailing 1-year fees (DefiLlama)
- Hyperliquid HIP-3: record **$5.2B** in one day, metals-led (The Block, Feb 2026)

## Slide 5: The risk that kills these exchanges. The price feed
**Message:** On-chain FX venues don't die from bad trades. They die from fake prices.
- **Jul 15, 2026:** Ostium's vault lost **$23.75M** after attackers pushed fake prices through its off-chain price service. The contracts themselves were not at fault (The Block post-mortem).
- Ostium's fees fell to ~**$33K** in Dec 1–21, 2026 (DefiLlama). New vault deposits were paused during recovery (The Defiant).
- **Aug 18, 2026:** one bad price print caused **$57.4M** of liquidations on HIP-3 (CMC report)
- **Lesson:** whoever can push a price can drain the vault. Our design removes that power.

## Slide 6: OrbitFX, the product
**Message:** A pro trading terminal for gold, FX and XLM on Stellar, with a vault anyone can join as the house.
- **Markets:** XAU/USD (20x), EUR/USD (25x), USD/MXN (10x), USD/ARS (3x), XLM/USD (10x). We list a market only if Reflector prices it on mainnet **and** the asset trades as a Stellar token.
- **Traders:** deposit USDC, go long or short, set TP/SL. Sign in with a passkey and pay no gas.
- **LPs:** deposit USDC into the vault. It earns trading, borrow and liquidation fees, and takes the other side of trades.
- **Take delivery:** close a position straight into real EURC, gold tokens or CETES in one atomic step
- **Arbitrage scanner:** finds USDC → A → B → USDC loops on the Stellar DEX and runs each in one atomic transaction

## Slide 7: Why this has to be on Stellar
**Message:** Each piece Stellar already has removes a problem other chains solve with off-chain trust.

| Stellar piece | What it does for OrbitFX |
|---|---|
| **Reflector oracle** (SEP-40; FX, CEX and DEX feeds; SCF has awarded it $444.8K) | On-chain FX and gold prices. No off-chain price signer to compromise, which is the Ostium failure mode |
| **Native USDC and EURC** (Circle) | Margin and settlement with no bridge risk |
| **DEX and path payments** | "Take delivery" into real assets, plus atomic multi-hop arbitrage that is all-or-nothing |
| **Passkey smart accounts** (secp256r1) | Face ID sign-in, no seed phrase |
| **Fee-bump transactions** | Users never need XLM |
| **Soroban** | The whole exchange: vault, orders, liquidations |
| **Blend / CCTP** *(Phase 3, mark as live or as design)* | Idle vault yield; USDC deposits from other chains |

## Slide 8: How it works. Nobody trades on a price they already know
**Message:** Orders fill at the next oracle price, read on-chain, so the vault can't be front-run and the keeper can't fake a price.
- **Step 1:** the trader submits an order. The contract records the time and locks the collateral.
- **Step 2:** a keeper triggers the fill at the **first Reflector round after** that time (`quote_after`). The keeper can only *trigger* a fill. It never supplies a price.
- **Guards:**
  - a second feed must agree (EUR vs the EURC DEX price);
  - stale and future-dated prices are refused;
  - weekend closure;
  - open-interest caps and skew fees.
- **Ostium comparison:** their price came from an off-chain signer that was compromised. Ours is read inside the contract from Reflector, which a DAO of Stellar organisations operates.
- Show the guard table from the README: each guarantee next to the contract check that enforces it

## Slide 9: Demo
**Message:** It runs today on testnet with live mainnet prices.
- Screenshot or QR of the terminal, plus 3–4 testnet transaction hashes and the contract IDs
- Flow: passkey sign-in → deposit → long gold 10x → price round → close into the gold token → LP vault share price moves
- Link to the 3-minute video

## Slide 10: Business model (simple revenue math)
**Message:** The protocol earns a small fee on every trade. At modest volume it's a real business.
- **Revenue lines:** open/close fee, hourly borrow fee, liquidation fee, and a protocol share of vault earnings
- **Assumptions (label on slide):**
  - 0.05% fee per open and per close, on position size;
  - the protocol keeps 30% and LPs get 70%;
  - borrow, funding and liquidation fees are **excluded**.

| Daily traded volume *(assumption)* | Fee revenue / year | Protocol share (30%) |
|---|---|---|
| $1.65M (= all Stellar DEX volume today) | ≈ $301K | ≈ $90K |
| $10M | ≈ $1.83M | ≈ $548K |
| $50M | ≈ $9.13M | ≈ $2.74M |

- Math: volume × 0.0005 × 365
- **Benchmark:** Ostium took $29.0M in fees in its trailing year on Arbitrum. The $50M/day row is well below that.
- LPs also earn when traders lose. ESMA's figure for retail CFD accounts that lose money is 74–89% **(search snippet only, so quote carefully or drop it)**.

## Slide 11: Go-to-market
**Message:** Start where Stellar is already strong: dollars, gold and Latin American currencies.
- **Gold first:** the largest on-chain RWA perp market ($573.7B in 8 months). GOLD/XAU tokens already exist on Stellar for delivery.
- **ARS and MXN:** Stellar's Latin American anchors and CETES/ARS tokens are already live. Argentina's crypto dollar traded at a 6.6% premium to the official rate in Oct 2026 (CriptoNoticias), which shows demand for FX hedging.
- **Three sides:**
  - **traders** (terminal, passkeys, no gas);
  - **LPs** (vault yield from fees, idle USDC in Blend);
  - **developers** (an SDK and API so wallets and apps can add FX and gold trading).
- **Distribution:** Stellar wallets (Varial/Freighter, LOBSTR), Latin American anchors, SCF and Stellar Hacks community
- **Compliance stance:** testnet now. Any real-money launch needs legal advice and geofencing, and we say so up front.

## Slide 12: Roadmap and ask
**Message:** A working testnet exchange today, mainnet with a capped vault next.
- **Now (built in the hackathon):** contracts, keeper, price relayer, indexer, terminal, vault. Testnet, with tests.
- **Next 3 months:**
  - external audit of the contracts;
  - a second oracle (RedStone, Pyth or Chainlink are now on Stellar) for median pricing;
  - Blend yield and CCTP deposits live;
  - guarded mainnet beta with a capped vault.
- **Then:** more Reflector FX markets as tokens appear (JPY, GBP, INR are priced but have no token yet); a developer API.
- **Ask:**
  - feedback and intros to Reflector and Latin American anchors;
  - an SCF Build award application to fund the audit (SCF Build awards go up to $150K in XLM, per communityfund.stellar.org);
  - early LPs for the mainnet beta.

---

## 3-minute demo video script (outline)

| Time | Screen | Voice-over (plain) |
|---|---|---|
| 0:00–0:15 | Title, then the Stellar numbers slide | "Stellar holds $4.96 billion in real-world assets but trades about $1.65 million a day. OrbitFX brings the world's biggest market, currencies and gold, to Stellar." |
| 0:15–0:35 | Terminal home, live XAU chart | "Prices come straight from Reflector, Stellar's own oracle. These are live mainnet prices copied to testnet." |
| 0:35–0:55 | Passkey sign-in, deposit test USDC | "Sign in with Face ID. No seed phrase, and you never need XLM. We sponsor the fees." |
| 0:55–1:30 | Open a 10x gold long; show "pending until next price round"; fill tx on stellar.expert | "Orders fill at the next oracle price, not the one on screen, so nobody can trade on a price they already know. The keeper only triggers the fill. The contract reads the price itself." |
| 1:30–1:50 | Price moves; PnL; close into the gold token via path payment | "Close and take delivery: the profit arrives as a real gold token in one atomic step." |
| 1:50–2:10 | Vault page: deposit, share price, fees earned | "Anyone can be the house. LPs earn the trading fees, and caps limit what any one market can cost them." |
| 2:10–2:30 | Arbitrage scanner, one-click loop | "The scanner finds currency loops on Stellar's DEX and runs each in one all-or-nothing transaction." |
| 2:30–2:45 | Guard table / Ostium slide | "Ostium lost $23.75 million to fake off-chain prices. Here, there is no off-chain price to fake." |
| 2:45–3:00 | Repo, contract IDs, test count, roadmap | "Open source, running on testnet, tested. Next: audit, a second oracle, and a capped mainnet beta." |

**Recording notes:**
- Record on testnet with real hashes visible.
- Say clearly which parts are bots or mocked.
- Keep it under 3:00.
