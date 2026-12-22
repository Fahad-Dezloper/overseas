# DoraHacks submission checklist: Stellar Hacks Full Orbit

**Deadline:** Dec 29, 2026, 20:00 UTC (2026/12/30 01:30 IST on DoraHacks). The DoraHacks countdown is the official clock. **Target: submit by Dec 29, 12:00 UTC.** Sources: the Full Orbit detail, rules and ideas pages (see `docs/research/SUBMISSIONS.md`).

## A. Eligibility gates (miss any one and the entry is out)
- [ ] **Repo is PUBLIC** on GitHub before the deadline.
  - The Rules require "a public source code repository".
  - Developing in a private repo is fine, but switch it to public before submitting. Only the user can make that change.
- [ ] Full source is in the repo: contracts, keeper, API, web, SDK.
- [ ] Something runs on Stellar testnet. The README lists **contract IDs** (test USDC, test-oracle, oracle-adapter, exchange) and **3–5 transaction hashes** with stellar.expert links (deposit, open, fill, close, liquidate).
- [ ] A **"How to run"** section in the README, or an `AGENTS.md`, with:
  - prerequisites;
  - env vars with a committed `.env.example` (no secrets);
  - **one command** that starts the demo against the deployed testnet contracts.
- [ ] **A live link** works on judging days. Warm it up, or note any cold start.
- [ ] All scored work is dated Dec 14–29. The repo as it stands at the deadline is what gets judged.
- [ ] No secrets or private keys anywhere in git history.

## B. Mapped to the scoring

### Working product (30 points; also breaks ties)
- [ ] Fresh clone → one command → demo runs. Test this on a clean machine or directory.
- [ ] Every README claim works when tried. Anything not live is labelled **"designed, not live"** or **"mocked"**, as the page asks.
- [ ] The scripted end-to-end testnet run is recorded with hashes: deposit → open → price round → close → liquidate.
- [ ] Keeper and price relayer have been running against testnet with no stuck orders (Phase 2 checkpoint).
- [ ] Bot traders and LPs are **disclosed as bots** in the README. Fake or borrowed on-chain evidence means disqualification.

### Innovation (25 points)
- [ ] The README opens with what is new for Stellar:
  - the first FX and gold perpetuals venue on Reflector's FX feed;
  - two-step `quote_after` fills;
  - take delivery into real tokens through path payments;
  - an atomic arbitrage scanner.
- [ ] Link to the organisers' own Ideas tab: "A market Stellar doesn't have yet… with proper oracle guards", plus the "Price guard" idea that our oracle-adapter implements.
- [ ] A short "Prior art" note:
  - Ostium, gTrade and Avantis on other chains;
  - what we do differently (on-chain oracle, no off-chain price signer).

### Market fit (25 points)
- [ ] "Who it's for": traders (gold, ARS, MXN), LPs, and developers via the SDK/API
- [ ] Sourced numbers only: $9.6T/day FX, $573.7B gold perps, $4.96B RWAs vs $1.65M/day DEX volume, the broker and Ostium economics
- [ ] Honest risk section: leveraged FX is regulated, we are testnet only, and a vault loses money when traders win

### Code quality (20 points)
- [ ] `cargo test` is green, with the **number of tests per crate in the README** (Chickenz-style).
- [ ] Clippy is clean, and TS lint and typecheck pass.
- [ ] Property tests: the vault never pays out more than it holds, and USDC is conserved.
- [ ] Architecture diagram plus a **guard table** (each guarantee next to the contract check that enforces it).
- [ ] Contracts emit events. Contract interfaces have doc comments.
- [ ] Clean commit history. A LICENSE file (e.g. MIT or Apache-2.0).

## C. DoraHacks BUIDL page fields
- [ ] **Name and one-line tagline**, e.g. "FX and gold perpetuals on Stellar, priced by Reflector".
- [ ] **Links:**
  - GitHub repo (required);
  - live app;
  - demo video (optional, but every top Agents winner had one);
  - pitch deck (PDF or Slides link).
- [ ] **Description**, in this order:
  1. hook;
  2. problem (money but no volume);
  3. what it does;
  4. how it works (two-step fills and guards);
  5. why Stellar (primitive → benefit table);
  6. **Testnet contracts and transactions**;
  7. how to run;
  8. what's live vs designed;
  9. business model;
  10. roadmap.
  - Aim for medium length, roughly the size of the 2nd-place Agents entry or shorter. Use headings and tables.
- [ ] **Categories/tags:** DeFi, Stablecoins, Soroban.
- [ ] Team info: the user's own profile and GitHub handle.
- [ ] Nothing hidden or misleading aimed at judges. No hidden text.

## D. Assets to produce (Phase 5)
- [ ] `pitch/` deck, 12 slides per `pitch/OUTLINE.md`, exported to PDF
- [ ] Demo video ≤ 3:00, per the script in OUTLINE.md. Upload to YouTube as unlisted or public.
- [ ] Terminal, vault and arbitrage screenshots for the README and BUIDL page
- [ ] README badges or links: live app, video, deck, contract IDs

## E. After submitting
- [ ] Re-open the BUIDL page while logged out and check that every link works.
- [ ] Keep the live app and keeper running through judging.
- [ ] Do not push scored changes after the deadline. The repo as it stood at the deadline is what counts.
- [ ] **If we win:** Didit ID check (government ID plus selfie), a W-8BEN, and a Stellar address we control, all within 14 days. Only the user can do these.
