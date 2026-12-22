# Market research for the pitch (checked 2026-12-22)

Every figure below has a source. **(snippet only)** means only a search snippet was seen; **UNVERIFIED** means no source was found.

## 1. How big FX is
- **Global FX trading: $9.6T per day** (BIS Triennial Survey, April 2025, up 28% from $7.5T in 2022). The US dollar is on one side of 89% of trades. https://www.bis.org/press/p250930.htm
- **Retail CFD trading (all assets): about $1.3T per day**, equal to ~14% of all FX trading in Q4 2025, up from 2.7% in Q4 2020 (Finance Magnates Intelligence, Feb 2026). https://www.financemagnates.com/forex/analysis/by-2028-retail-cfd-could-rival-us-stock-markets-this-metric-shows-how-close-we-are/
- **ESMA (2018):** "74-89% of retail investor accounts lose money" on CFDs **(snippet only)**. IG's UK site today shows 70%.

## 2. FX brokers are profitable businesses
| Broker | Latest figures | Source |
|---|---|---|
| Plus500 (2025) | Revenue **$792.4M**, EBITDA **$348.1M** (~44% margin), 242,440 active customers | [FinanceMagnates](https://www.financemagnates.com/forex/plus500s-average-client-deposit-jumps-124-in-2025-launches-100m-share-buyback/) |
| IG Group (2025) | Revenue **£1,123.4M**, EBITDA £531.1M, ~282k active customers | [FinanceMagnates](https://www.financemagnates.com/forex/brokers/ig-group-publishes-first-annual-report-under-new-calendar-details-112-billion-revenue/amp) |
| CMC Markets (year to Mar 2026) | Net operating income **£392.6M**, profit before tax £101.3M | [CMC](https://www.cmcmarkets.com/group/press-releases/cmc-markets-releases-preliminary-results-for-the-year-ended-31-march-2026) |
| eToro (2025) | Net contribution **$868M**, net income **$216M**, 3.81M funded accounts | [eToro](https://www.etoro.com/news-and-analysis/press-releases/etoro-reports-fourth-quarter-and-full-year-2025-results/) |
| OANDA | Acquired by FTMO (closed Dec 1, 2025); FTMO's accounts show ~$421.9M paid | [OANDA](https://www.oanda.com/group/press-release/oanda-acquired-by-ftmo/), [FXNewsGroup](https://fxnewsgroup.com/forex-news/retail-forex/ftmo-2025-revenues-rise-31-to-422m-paid-422m-for-oanda/) |
| Exness | >$4.8T monthly volume, Oct 2023 (no newer figure found) | [FinanceMagnates](https://www.financemagnates.com/forex/48-trillion-exness-sets-record-with-october-trading-volume/amp) |

**How brokers earn:** spread, plus overnight financing, plus keeping client losses on their own book. That last part is the same model as an LP vault taking the other side of trades. Plus500 reports client winning streaks as losses that "even out over time" **(snippet only)**.

## 3. On-chain FX and gold exchanges
- **Ostium** (Arbitrum, LP vault model):
  - Raised **$27.8M**, led by General Catalyst and Jump Crypto (Dec 2025), at about a $250M valuation. Had done $25B cumulative volume, $5B of it in metals. [The Block](https://www.theblock.co/news/business/2025-12-03-harvard-alumni-founded-ostium-lands-24-million-in-fresh-funding-to-scale-onchain-perpetuals-for-rwas-381241)
  - Fees **$3.4–5.9M per month** Jan–Jun 2026; trailing 1-year fees $29.0M, revenue $13.9M (DefiLlama).
  - **On Jul 15, 2026, $23.75M was drained from its vault** through faked prices from its off-chain price service. Fees fell to about $33K in Dec 1–21. [The Block post-mortem](https://www.theblock.co/news/ecosystems/2026-07-30-ostium-post-mortem-exploit-410122)
- **gTrade:** $47.2M revenue all-time; $4.56M trailing 1 year, and declining (DefiLlama).
- **Avantis:** $4.59M trailing 1-year revenue (DefiLlama).
- **GMX:** gold and silver markets launched April 2026 on Chainlink prices **(snippet only)**.
- **Hyperliquid HIP-3:** record **$5.2B** in one day (Feb 5, 2026); trade.xyz's silver market did $4.09B of it. [The Block](https://www.theblock.co/news/ecosystems/2026-02-10-hyperliquids-permissionless-perps-5-2-billion-daily-volume-metals-record-activity-389111)
- **CoinMarketCap RWA Perps Report** (Aug 2026): [PDF](https://s3.coinmarketcap.com/uploads/CMC_RWA_Perps_Quarterly_Report_Aug_2026.pdf)
  - **$3.16T** traded in 8 months; August alone was $799.5B.
  - **Gold is the largest market at $573.7B.**
  - **FX majors fell from 34% of volume to ~0.1%**: traders follow volatility.
  - One bad price print caused **$57.4M** of liquidations on HIP-3 (Aug 18, 2026).

**What this means for us:**
1. **Lead with gold and high-volatility emerging-market currencies (ARS, MXN)**, not EUR/USD.
2. **Price security is the business.** Ostium lost $23.75M to faked off-chain prices. Our prices are read on-chain from Reflector, whose oracle network is run by a DAO of Stellar ecosystem organisations. The keeper can only trigger a fill; it can't supply a price. Prices are also cross-checked against a second feed.

## 4. Stellar has the money but not the volume
| Metric (read 2026-12-22) | Value | Source |
|---|---|---|
| Real-world assets on Stellar | **$4.96B** | https://app.rwa.xyz/networks/stellar |
| Stablecoins | ~$574–582M | rwa.xyz, DefiLlama |
| DeFi TVL | **$177.3M** | DefiLlama |
| All Stellar DEX volume | **$1.65M per day**; $120.3M per 30 days | DefiLlama |
| 30-day DEX volume by venue | Stellar DEX $63.4M, Aquarius $42.7M, Stellar AMM $9.1M, Sushi $4.5M, Soroswap $0.45M | DefiLlama |
| RedStone (Aug 2026) | RWAs >$3B but only ~$2M in Blend pools that accept them | [crypto.news](https://crypto.news/stellars-3b-rwa-market-faces-a-2m-defi-gap/) |

**Daily DEX volume is about 0.03% of the RWA value sitting on Stellar.**

**Funding already flowing in:**
- SCF has awarded 42M XLM across 656 submissions.
- SCF rounds #42–43 gave $5.5M to 55 companies.
- SDF's Enterprise Fund portfolio is over $100M.

**SDF's own 2026 strategy** ([stellar.org/strategy](https://stellar.org/strategy)):
- make Stellar "the best platform for competitive DeFi protocols";
- a "Liquidity depth" initiative;
- a $1B target for growth in network asset value.

SDF's Q2 2026 report: "Distribution doesn't happen because assets exist… it happens because builders make assets usable."

## 5. Cross-currency arbitrage
- **Argentina (Oct 2026):** Binance P2P paid 1,612.6 ARS per USDT against the official 1,512.81, a **6.6% gap**. [CriptoNoticias](https://www.criptonoticias.com/mercados/dolar-cripto-1600-pesos-argentina-brecha-oficial/)
- **Academic paper** (Niu, EPFL, [arXiv 2410.22443](https://arxiv.org/html/2410.22443)): median P2P premiums of Argentina 24.9%, Angola 27%, Ethiopia 58%, Iran 168%. Currencies with capital controls average 11%, against 1% for the rest.
- **Caveat:** these premiums are mostly one-way, a price paid to get access to dollars. They aren't a riskless loop. The friend's "2–5% per loop" is **UNVERIFIED**.
- **Stellar path payments** convert across up to 5 hops in one atomic transaction: if any step fails, everything fails. [Stellar docs](https://developers.stellar.org/docs/learn/fundamentals/transactions/list-of-operations)

## Still unverified
- Revenue for XM, Pepperstone (group) and OANDA
- A current Exness volume figure
- Vault APRs for gTrade and Avantis
- SCF award amounts for Blend, Reflector, Phoenix and Etherfuse
- Any explicit Meridian 2026 statement on DeFi volume
- Turkey's premium
- Ostium's volume and status after the exploit
