# Submission research: what wins Stellar hackathons (checked 2026-12-22)

Sources are DoraHacks pages read in a browser on 2026-12-22, plus repo READMEs read with the GitHub API. **UNVERIFIED** means no primary source was found.

---

## 1. Full Orbit: the exact rules

Sources: https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail, `/rules` (last updated Dec 9, 2026), `/ideas`.

**Deadline:** Dec 29, 2026 at 20:00 UTC. DoraHacks shows it as 2026/12/30 01:30 in IST. Per the Rules, "the DoraHacks countdown is the official clock". Late entries are not accepted.

**Prizes:** $10,000 in XLM, split across the top 10: $3,000 / $2,000 / $1,250 / $1,000 / $750, then $400 each for 6th–10th. There are **no sponsor or bonus tracks**. The field had 739 builds and 1,656 hackers on Dec 22.

### Eligibility requirements (all three)
1. **A public open-source repo.** It can be on GitHub, GitLab or Bitbucket and must hold the full source code and a clear README. The README says what the project does, who it is for and how to run it.
   - The page asks entrants to say if something is unfinished or mocked.
   - Rule 4 calls it "a public source code repository".
   - ⚠️ **A private repo is not eligible.** The repo must be public by the deadline (see the checklist).
2. **Something that runs on Stellar**, on testnet or mainnet, with **contract IDs or transaction hashes** so judges can verify it.
3. **Clear run instructions.** Put a "How to run" section in the README, or an `AGENTS.md`. It needs the setup steps, the env vars (no secrets) and **the one command that starts the demo**. A live link also counts.

A **demo video is optional** here. Earlier Stellar Hacks (ZK Gaming, Scaffold Stellar) required one.

### Judging (out of 100)
Judges "will clone, build and run submissions, check on-chain references".

| Criterion | Points | Question the judges ask |
|---|---|---|
| Working product | 30 | Does it build, run and do what the README says? |
| Innovation | 25 | Is this new for Stellar, or a real twist on a known idea? |
| Market fit | 25 | Who is it for, and would they actually use it? |
| Code quality | 20 | Would another developer trust it and build on it? |

### Other rules that matter
- **Claims the judges can't confirm count as not done.**
- **Ties go to the higher Working product score.**
- **Only work done during the submission period (Dec 14–29) is scored.** The repo is judged as it stood at the deadline.
- **Disqualification** for:
  - "hidden or misleading content meant to influence how a submission is evaluated";
  - "fake or borrowed on-chain evidence";
  - using several accounts.
- **Submissions are public** and not treated as confidential. SDF gets a licence to show the name, description, screenshots, demo video and code excerpts.
- **Winners** must pass a Didit identity check: government photo ID, a live selfie, and sanctions/PEP screening. They also file a W-8BEN (non-US) within 14 days and receive the prize in XLM to a Stellar address they control.

### What the Ideas tab tells us
- **Our idea is listed under "Wild — moonshots":** "A market Stellar doesn't have yet. A prediction market, an options venue or a collateral-backed stablecoin, with proper oracle guards." The organisers are asking for exactly this kind of project, and "proper oracle guards" is the part they will check.
- **"Price guard" is the first "Mild" idea:** a contract that reads several oracles and refuses stale or wildly different prices. Our `oracle-adapter` already does this, so we should name it that way in the README.
- **Also listed:** "Deposit from any chain" (CCTP) and "No seed phrase, no fees" (passkeys plus sponsored transactions). Those are our Phase 3 items, and each one we ship ticks a box the organisers wrote themselves.
- **Ideas they say are overbuilt:** shielded pools and mixers, x402 paywalls, agent registries and marketplaces, ZK KYC gates, proof-of-reserves demos, and Battleship or poker clones. We are in none of these.
- **Their warning:** "A sharp, working 'mild' project beats an unfinished moonshot." Scope discipline matters more than feature count.
- **From the Mixtape section:**
  - Freighter has been **renamed Varial**, so UI copy should say "Varial (Freighter)".
  - MetaMask now has Stellar as a default network.
  - RedStone, Pyth and Chainlink now sit alongside Reflector, so a second oracle source is available for cross-checks.

---

## 2. Past winners studied (12 projects across 5 Stellar hackathons)

| Hackathon | Place | Project | What it is | BUIDL page | Video | Live link | Repo README |
|---|---|---|---|---|---|---|---|
| Stellar Hacks: Agents ([winners](https://dorahacks.io/hackathon/stellar-agents-x402-stripe-mpp/winner)) | 1st ($5K) | **Cards402** ([buidl](https://dorahacks.io/build/42819)) | Agent wallets that buy real Visa cards with USDC/XLM in ~60 s | Medium length. One-line hook, then "how it works" bullets, then a control-plane feature list (limits, approval queue, kill switch, audit log) | YouTube | cards402.com | ~4.8 KB: repo structure, components, quick start, architecture |
| Agents | 2nd | **CleverCon** ([buidl](https://dorahacks.io/build/42656)) | Agent marketplace; a Soroban vault enforces budgets | Very long (~15K chars): problem, architecture, ASCII fund-flow diagram, table of on-chain guarantees, testnet agents table | YouTube | onrender app | README not readable via API |
| Agents | 3rd | **RenderGate** ([buidl](https://dorahacks.io/build/42807)) | Pay-per-render headless browser for agents (x402) | Short (~2K chars) | YouTube | GitHub page | ~10 KB: why, how, tested sites, API reference |
| Agents | 4th | **x402-mcp-stellar-template** ([buidl](https://dorahacks.io/build/42579)) | One-line middleware for x402 on Stellar | Short | YouTube | live demo app | n/a |
| Agents | 5th | **Toll** ([buidl](https://dorahacks.io/build/42585)) | Per-call USDC payments for MCP servers | Short | YouTube | tollpay.xyz plus API and docs | ~8.8 KB: Problem, Solution, How it works, **Why Stellar**, **Live on Mainnet**, 5-minute quick start, Security |
| ZK Gaming ([winners](https://dorahacks.io/hackathon/stellar-hacks-zk-gaming/winner)) | 1st | **Chickenz** ([buidl](https://dorahacks.io/build/39887)) | Real-time multiplayer platformer; RISC Zero proof of the match, settled on Soroban | Medium. Live link and source first, then "What is it?" | YouTube | chickenz.io | ~10.5 KB. **Quick start with test counts** (64 sim, 49 Rust, 311 server, 20 Soroban); env vars; deploy steps; testnet contracts |
| ZK Gaming | 2nd | **xray.games** ([buidl](https://dorahacks.io/build/39622)) | Arcade where skill is proven by ZK circuits | Long and structured: architecture, trust model, circuits, **Mainnet Contracts**, **Testnet Contracts**, links to two technical blog posts | YouTube | xray.games | ~4.4 KB: circuits, trust model, build, mainnet contracts |
| ZK Gaming | 3rd | **Stellar Poker** | Private poker with coSNARKs | n/a | n/a | n/a | n/a |
| Blend ([recap](https://dorahacks.io/blog/events/stellar-blend-recap)) | 1st | **Blend Pool Creator** | Wizard that deploys custom Blend pools | n/a | n/a | testnet | n/a |
| Blend | 2nd / 3rd | **Comet x Hoops**, **YieldBack.Cash** | Backstop liquidity in a swap UI; fixed-rate bonds routed to Blend | n/a | n/a | n/a | n/a |
| PaltaLabs Swaps & Vaults ([winners](https://dorahacks.io/hackathon/stellar-hacks-paltalabs/winner)) | 1st / 2nd / 3rd | **DeFi Quest**, **Verbex**, **Soroswap Pro Trader** ([buidl](https://dorahacks.io/build/30659)) | DeFi onboarding; chat-driven DeFi; limit and grid orders on Soroswap with Telegram alerts | Pro Trader: short, emoji headers, feature list | YouTube | n/a | n/a |
| Scaffold Stellar ([winners](https://dorahacks.io/hackathon/scaffoldstellar/winner)) | 1st / 2nd / 3rd | **Splicers**, **No Loss Lottery**, **Streamr** | NFT battles with oracle randomness; no-loss lottery on DeFi yield; payment streams | n/a | required | n/a | n/a |
| (earlier SDF event) | 1st, per task brief | **PayZoll** ([buidl](https://dorahacks.io/buidl/25141)) | Payroll with automatic multi-hop path-payment swaps | Medium. Overview, features, how it works, **prior project disclosure**, vision | Drive folder | payzoll.xyz | n/a |

**Not fully read:** the Stellar Poker, Blend and Scaffold winner BUIDL pages, and the "Real-World ZK" winners. The winners page for Real-World ZK returned nothing at the slug we guessed.

**Noteworthy:** the same builder (@ash_ctx) won **1st in both Agents (Cards402) and ZK Gaming (Chickenz)**. Both entries are live, polished products with a real domain, a video and a README with a quick start. That is the bar for first place.

---

## 3. What the winners had in common
1. **Every studied winner with a readable BUIDL page linked three things:** a GitHub repo, a demo video (YouTube, typically 2–5 min; exact lengths **UNVERIFIED**), and a live URL. A video is optional for Full Orbit, but all of the top Agents winners had one.
2. **A one-sentence hook a non-expert gets.**
   - Cards402: pay XLM/USDC, get a Visa card in about 60 seconds.
   - Toll: Stripe for MCP servers.
   - Each hook uses a known product as the analogy. Ours: **"Ostium/Plus500-style FX and gold trading, on Stellar's own oracle."**
3. **On-chain proof is front and centre.**
   - xray.games and Toll have "Mainnet Contracts" or "Live on Mainnet" sections.
   - Chickenz lists its testnet contracts.
   - CleverCon tells judges to check its wallet balance on stellar.expert.
4. **They show that the guarantees are on-chain, with a table of them.** CleverCon's table maps each guarantee to how the contract enforces it. We should do the same for the oracle and vault guards.
5. **They answer "Why Stellar" in concrete terms.** Toll's version: sub-cent fees make a $0.001 call viable. Ours: Reflector's FX feeds, native USDC/EURC, path payments, passkeys.
6. **Their READMEs are runnable.**
   - Quick start first, then architecture.
   - Chickenz prints test counts per layer, which is direct evidence for the code-quality score.
7. **They describe a real user and a business**, not a tech demo. Cards402 lists the controls an operator actually wants.
8. **They're honest about scope.** PayZoll has a "Prior Project Disclosure" section and a "Features in progress" list. Full Orbit explicitly rewards "honest work-in-progress".
9. **DeFi winners on Stellar have so far been small composability tools** (pool wizard, swap UI, limit orders). A full exchange with its own risk engine would stand out on scope, but only if it actually runs.

---

## 4. Mistakes to avoid
- **A private repo.** That makes the entry ineligible.
- **Claiming features judges can't run.** They count as not done.
  - Mark Blend, CCTP and MoneyGram as "designed / not live" unless they really execute on testnet.
- **Fake activity.**
  - Bot trading on testnet is fine if it is **disclosed** as bots.
  - Presenting it as users or borrowed on-chain evidence is grounds for disqualification.
  - No hidden text aimed at judges.
- **Work dated before Dec 14.** Only submission-period work is scored. Our commits start Dec 22, which is fine.
- **More than one command to start.**
  - Judges will run it, so `pnpm i && pnpm demo` or a Docker compose file should bring up the demo against deployed testnet contracts.
  - Contract IDs belong in the README and in a committed (non-secret) config.
- **Secrets in the repo.** Keeper keys go in `.env.example` with placeholders, and testnet keys are generated on first run.
- **Overclaiming the market.** Use only the sourced numbers in MARKET.md and flag the legal limits on leveraged FX for retail.
- **A broken live link at judging time.** Free hosts like Render sleep, so warm it up or note the cold start.
- **The `node` hook.** The repo's JS apps can't be run in this workspace without permission. Test the "How to run" path end to end on a clean clone before submitting.

---

## 5. SCF funding for the protocols we build on (fills MARKET.md gaps)
Source: SCF project pages on communityfund.stellar.org, read 2026-12-22. Totals are as shown by SCF and are paid in XLM at USD value.

| Project | SCF total awarded | Rounds | Source |
|---|---|---|---|
| **Reflector** (our oracle) | **$444.8K** over 4 awards | SCF #15 $148.8K; #20 $96K; #26 "CEX Price Feeds" $100K; #29 "Reflector DAO" $100K | https://communityfund.stellar.org/project/reflector-5w2 |
| Soroswap | $346.8K over 4 awards | #15 $57.6K; #17 $139.2K; #21 $100K; Liquidity Award '24 Q1 $50K | https://communityfund.stellar.org/project/soroswapfinance-yax |
| Phoenix | $394.5K over 7 submissions | awards in #16, #20 and #25, plus a Liquidity Award | https://communityfund.stellar.org/project/phoenix-svj |
| Aquarius | $391.0K | #17 $147K; #23 $94K; #27 $50K; Liquidity Award $100K shown as "Pending" | https://communityfund.stellar.org/project/aquarius-l4a |
| DeFindex | $150.0K | #28 $100K; #32 $50K | https://communityfund.stellar.org/project/defindex-defi-made-easy-sc2 |
| Blend, Etherfuse, Zenex/Templar | **UNVERIFIED**: not found in the SCF project list | | |

**Pitch use:** SDF has put **$444.8K** into Reflector alone, including a grant specifically for CEX price feeds. Building a derivatives venue on Reflector uses infrastructure the ecosystem already paid for. Reflector's own SCF description names "derivatives" as a target use.

## 6. Ostium after the exploit (fills a MARKET.md gap)
- **Jul 15, 2026:** trading paused after its vault was drained.
- **Post-mortem:** blamed off-chain access that pushed fake prices, and said the contracts themselves were not at fault. [The Block](https://www.theblock.co/news/ecosystems/2026-07-30-ostium-post-mortem-exploit-410122)
- **Reopening:** Ostium said it would reopen trading on **Jul 23, 2026**, marking open positions to live prices. New OLP (vault) deposits stayed paused during recovery. [The Defiant](https://thedefiant.io/news/defi/ostium-to-reopen-trading-july-23-after-23-8m-vault-exploit)
- **Still UNVERIFIED:** whether it actually reopened, any Oct 30 "phase-two recovery" (a user post only), and its volume in Nov–Dec. MARKET.md's DefiLlama figure of ~$33K in fees for Dec 1–21 suggests activity has collapsed.
