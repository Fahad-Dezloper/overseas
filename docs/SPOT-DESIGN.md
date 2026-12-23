# OrbitFX spot exchange: design

Status: proposed on 23 December 2026. Replaces the Pro and Practice parts of [ARCHITECTURE-V2.md](ARCHITECTURE-V2.md). Nothing in "Remote account" is built yet.

## Goal

Buy gold and currencies with USDC from a Stellar wallet, own the real token, and sell back to USDC on Stellar. No leverage, no OrbitFX liquidity, no operator who can take funds.

Two routes, chosen per order:

| Route | When | Where the asset sits |
|---|---|---|
| Stellar | The asset is liquid on Stellar and the order is under its limit | The user's Stellar wallet |
| Base | No usable market on Stellar | The user's own account contract on Base, controlled by the Stellar wallet |

## Assets at launch

Limits are the largest order that kept total cost near 0.5% on 23 December. The app should recompute them from live quotes; the table is a sanity bound.

| Asset | Token | Route | Limit (USDC) |
|---|---|---|---|
| Euro | EURC (Circle) | Stellar | 25,000 |
| US treasuries | USTRY (Etherfuse) | Stellar | 100,000 |
| Mexican treasuries | CETES (Etherfuse) | Stellar | 100,000 |
| Brazilian treasuries | TESOURO (Etherfuse) | Stellar | 25,000 |
| South African rand | ZARZ (Zeam) | Stellar | 2,500 |
| Gold | PAXG (Paxos) `0xe904AEA5E1b110c9174728fA2efFc8aeD19E98Ef` | Base | 50,000 |
| Swiss franc | ZCHF (Frankencoin) `0xD4dD9e2F021BB459D5A5f6c24C12fE09c5D45553` | Base | 50,000 |
| Singapore dollar | XSGD (StraitsX) `0x0A4C9cb2778aB3302996A34BeFCF9a8Bc288C33b` | Base | 50,000 |
| British pound | tGBP `0x27f6c8289550fCE67f6B50BeD1F519966aFE5287` | Base | 5,000 |

- Treasuries give peso and real exposure but are yield-bearing bonds, not cash. Label them so.
- Buy then immediately sell on Base, trading cost only, KyberSwap quotes: 1,000 USDC loses 0.09% (gold), 0.13% (CHF), 0.06% (SGD), 0.16% (GBP).
- Paxos lists the PAXG address on its own site. Check the other issuers' sites before mainnet, and tGBP's eligibility terms.
- Tokens are matched by issuer or contract address, never by ticker. Fake XAUT, PAXG and INR assets exist on Stellar.
- Next: Japanese yen (JPYC on Polygon), Canadian dollar (CADC on Base). Rupee: no genuine liquid token was found on any chain.
- Gold on Stellar exists (Matrixdock XAUM) but costs about 1.6% to buy. Compare it again later.

## Remote account on Base

Each Stellar address has one account contract on Base. Its address is computed from the Stellar public key, so it is known before it exists.

Circle CCTP carries both the money and the instruction. A CCTP message names the Stellar address that authorised the burn (`messageSender`), and Circle attests it. The Base router accepts an order only if:

- it came from Stellar (domain 27) through Circle's contracts,
- the target account is the one derived from `messageSender`,
- the order has not expired, and enough gas was supplied.

The account has two exits only: a swap to or from USDC, and a CCTP burn to its own Stellar address. There is no owner key, admin or upgrade. The token, pool, minimum output, deadline and maximum relay fee are in the order the user signs, so the relayer cannot change them.

### Buy
1. The user signs one Stellar transaction calling the OrbitFX gateway contract. It takes our fee, then approves and burns USDC through CCTP with the user as the caller, and attaches the order.
2. Circle attests in about 5 seconds.
3. A relayer submits it to the Base router: mint USDC to the account, create the account if new, pay the relay fee, swap with the signed minimum.
4. If the swap fails, the same transaction burns the USDC back to the user's Stellar address, less the relay fee.

### Sell
1. The user signs a burn of 0.000001 USDC carrying the sell order. The tiny burn exists to prove who sent it.
2. The account swaps the asset to USDC and burns it to the user's Stellar address through Circle's `CctpForwarder`.
3. The relayer submits the final mint on Stellar. Anyone else can do this too.

### Why not the alternatives
| Option | Reason |
|---|---|
| Wrapped token on Stellar | The user owns a claim on a shared vault, which is a target; needs its own bridge trust. Worth it only if users need the asset inside Stellar DeFi |
| NEAR Intents balances | No testnet; exploited for about $3.8M in October 2026 (press report) |
| NEAR Chain Signatures | Needs our own NEAR contract; no native Stellar control found |
| Delegation (CAP-71, Protocol 27) | Lets a contract wallet delegate its signature check. Holds no funds and does not cross chains |

## Fees

| Order | Fee |
|---|---|
| Stellar, first 1,000 USDC of the order | Free |
| Stellar, the part above | 0.10% |
| Base, each way | Live network cost x 1.25, plus 0.20% |

Per order, so no wallet tracking is needed. Splitting a Stellar order avoids the fee but costs us nothing; splitting a Base order repeats its fixed cost for the user. Minimum Base order: 20 USDC.

## What users must be told

- **Trust.** Circle attests every order. If Circle's attestation were forged or paused, remote accounts could be drained or stuck. The token issuers can freeze tokens (Paxos, StraitsX, Circle and others).
- **Location.** Gold bought here is on Base, not in the Stellar wallet. The portfolio shows both, with the account address.
- **Recovery.** Losing the Stellar key loses the remote account too.
- **Relayer.** If ours is down, orders wait; anyone can submit them.

## Unproven, in the order to test

1. The gateway's single signature. Circle's contract requires the caller's authorisation and a prior token approval; the gateway must do both while `messageSender` stays the user.
2. A full round trip on testnet: burn, hook, swap, return.
3. The automatic return when a swap fails.
4. Real gas use. Costs so far are estimates.

## Testnet demo

Stellar testnet and Base Sepolia, with Circle's test USDC. EURC has an official test token there. Gold, francs, Singapore dollars and pounds have none, so we issue clearly labelled mock tokens and open small Uniswap pools for them. Circle's faucet gives 20 USDC per 2 hours, so demo orders are a few dollars.

## Build plan

| Day | Work | Checkpoint |
|---|---|---|
| 24 | Gateway on Stellar, router and account on Base Sepolia | One buy and one sell complete on testnet |
| 25 | Failure return, relayer, price limits, fees | A failed swap returns the money |
| 26 | Swap screen uses both routes; spot screen with Stellar's order book; portfolio; perp screens removed | Works with a real wallet |
| 27 | Security pass and attack tests | No path pays anyone but the owner |
| 28 | README, deck, video, clean-machine test | Another person can run it |
| 29 | Buffer, submission before 20:00 UTC | Submitted |

If the first round trip does not work by the end of 25 December, the Base route ships as live prices only and the demo is the Stellar route.

## Sources

Circle: [CCTP on Stellar](https://developers.circle.com/cctp/references/stellar.md), [stellar-cctp source](https://github.com/circlefin/stellar-cctp). Paxos: [PAXG addresses](https://docs.paxos.com/guides/stablecoin/paxg/mainnet). Stellar: [CAPs](https://github.com/stellar/stellar-protocol/tree/master/core). Prices: Horizon path quotes, KyberSwap and Reflector, 23 December 2026.
