# Overseas spot exchange: design

Status: approved and in progress since 23 December 2026.

## Goal

Buy gold and currencies with USDC from a Stellar wallet, own the real token, and sell back to USDC on Stellar. No leverage, no liquidity of our own, no operator who can take funds.

Two routes, chosen per order:

| Route | When | Where the asset sits |
|---|---|---|
| Stellar | The asset is liquid on Stellar and the order is under its limit | The user's Stellar wallet |
| Base | No usable market on Stellar | The user's own account contract on Base, controlled by the Stellar wallet |

## Assets at launch

Limits are the largest order that kept total cost near 0.5% on 23 December. The app should recompute them from live quotes; the table is a sanity bound.

| Asset | Token | Route | Limit (USDC) |
|---|---|---|---|
| Euro | EURC (Circle) | Stellar or Base, whichever is better | 25,000 on Stellar, 50,000 on Base |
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
- Circle's message has not been used before.

The account has two exits only: a swap to or from USDC, and a CCTP burn to its own Stellar address. There is no owner key, admin or upgrade. The token, pool, minimum output, deadline and maximum relay fee are in the order the user signs, so the relayer cannot change them. The relay fee is also capped at 2 USDC in both contracts, whatever was signed.

### Buy
1. The user signs one Stellar transaction calling the Overseas gateway contract. It approves and burns USDC through CCTP with the user as the caller, and attaches the order.
2. Circle attests in about 5 seconds.
3. A relayer submits it to the Base router: mint USDC to the account, create the account if new, pay the relay fee, take our fee and swap with the signed minimum.
4. If the price is past the minimum, the delivery reverts as a whole and the message can be delivered again. After the deadline (5 minutes) the only thing it can do is burn the USDC back to the user's Stellar address, less the relay fee. Our fee is charged only on orders that fill.

Reverting matters. Anyone can deliver an order, so if one failed swap could end it, an attacker could push the price for one transaction, collect the relay fee and leave the user with a refund. The first version had that flaw, and our security review found it.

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
- **Price.** Orders can be seen before they fill, so expect to get close to the signed minimum on a busy market. That is why the app keeps the minimum tight and shows it.
- **One market.** An asset on Base can only be sold in a pool against USDC. If its liquidity left or its issuer froze it, it would be stuck there.

## Evidence

| Claim | Evidence |
|---|---|
| One signature sends an order, and Circle records the user as its sender | Testnet order [`009f8150…`](https://stellar.expert/explorer/testnet/tx/009f815064667205958d11f26ebbc168a19fbb7e0b9d8169ce8b8549fd7910d7) |
| The Base router accepts that message, and an expired order sends the money back | Same message, run on a local copy of Base Sepolia |
| The contracts work with Circle's live contracts and the real gold, franc, SGD and pound pools | Fork tests in `packages/evm/test/fork`; 100 USDC in and out returned 99.50 to 99.54 |
| A buy, a sale and a refund run through our relayer with one signature each | 23 December: real testnet orders [`a7c00415…`](https://stellar.expert/explorer/testnet/tx/a7c00415920bf6604d91d9d715c249803e491c129d9a803799363e8faa9d04b9), [`e2cad35b…`](https://stellar.expert/explorer/testnet/tx/e2cad35bbfbe2ea46e47f7d6af871be8c3cbb2f27648986607931bfd156ebe39) and [`ba23c142…`](https://stellar.expert/explorer/testnet/tx/ba23c1420404584382b9a868a470204043625f69daf48e8de545eece93616365), confirmed by Circle and delivered to a local copy of Base Sepolia. Bought 33 seconds and sold 22 seconds after signing |
| A full round trip on the public test networks: 10 USDC to gold on Base and back | 23 December. Buy, 17 seconds: [`f17c364e…`](https://stellar.expert/explorer/testnet/tx/f17c364efe42b626f7aca15eb6f590641d18c4247fba80da550b03f5f17cfbb5) then [`0x7d4ebec1…`](https://sepolia.basescan.org/tx/0x7d4ebec18fd522b95494bb1d02eb1af642ab6cd17c17496424c5c7a15b3c9699). Sale, 31 seconds: [`a042178f…`](https://stellar.expert/explorer/testnet/tx/a042178fa93aabd52c72f57307df27045f838a07948d6504bc027e30f5695cb0), [`0xd785def5…`](https://sepolia.basescan.org/tx/0xd785def5280f33dcfc20757180e4a1fd5e31a7e34c30d278e74ee4cb5c181121), paid out in [`4437fe34…`](https://stellar.expert/explorer/testnet/tx/4437fe3457503c397064ca62738a92967d8c8fd59557389ed3983b2c9be2ebe5). 9.91 USDC came back |
| A purchase that cannot fill is refunded to the Stellar wallet | Same day: [`21fb49ac…`](https://stellar.expert/explorer/testnet/tx/21fb49acb5cad0ae3b47eb4e7f461131acb4b75b0aa7e0b80b4d9406ec578598), refunded in [`0x34650b7e…`](https://sepolia.basescan.org/tx/0x34650b7ed34ab541529e2fc299227031f0199879d50c95316a66427944d64c01). It cost 0.02 USDC. Two relayers raced to deliver it and it was paid once |

Repeat it with `pnpm --filter @overseas/keeper remote:demo`.

### The trade in the pitch video

25 December, on the public test networks, all signed by one Stellar wallet, [`GDHF57HD…`](https://stellar.expert/explorer/testnet/account/GDHF57HD72OCPGNB5KFWMRYN6TA5RHID4QMMYYMU3T55XCGKAL3H4BZT). Its account on Base is [`0xd150a270…`](https://base-sepolia.blockscout.com/address/0xd150a270f79dab3852386f2dbe4926756bc7490b).

| Time (UTC) | Chain | What happened |
|---|---|---|
| 15:39:04 | Stellar | [20 USDC bought 18.64 EURC](https://stellar.expert/explorer/testnet/tx/74a6cde6dcd4d4fc9cfb0e143d5a9548d3cfb1f4354b7846443d7ff63fb87bc9) |
| 15:39:29 | Stellar | [Signed the gold order: 20 USDC burned with the order attached](https://stellar.expert/explorer/testnet/tx/e918b8a356c9a707e6db1ae311da8e51b15860c68c0824347e29771571dbc4a9) |
| 15:39:41 | Base | [20 USDC arrived, the account was created and bought 0.005464 PAXG](https://base-sepolia.blockscout.com/tx/0xc25155e8d5fd00d296ad43b2baf5fec9571fbd7a8cf59189ee46921e1678aea8) |
| 15:40:19 | Stellar | [Signed the sale](https://stellar.expert/explorer/testnet/tx/55ed046b4613ab010bb955d5b0996036b7470b735771990073bfec726e51bc99) |
| 15:40:30 | Base | [Gold sold, USDC sent home](https://base-sepolia.blockscout.com/tx/0xba917a1f4f3b6040f145926cb453d444d2940747f1dbb721f50167451198ce25) |
| 15:40:44 | Stellar | [19.86 USDC back in the wallet](https://stellar.expert/explorer/testnet/tx/eb71507e5277eeaa399b537be872e56b9144695116c83775c8769b2332a2bbbc) |

## Testnet demo

Stellar testnet and Base Sepolia, with Circle's test USDC. EURC has an official test token there. Gold, francs, Singapore dollars and pounds have none, so we issue clearly labelled mock tokens and open small Uniswap pools for them. Circle's faucet gives 20 USDC per 2 hours, so demo orders are a few dollars.

## Sources

Circle: [CCTP on Stellar](https://developers.circle.com/cctp/references/stellar.md), [stellar-cctp source](https://github.com/circlefin/stellar-cctp). Paxos: [PAXG addresses](https://docs.paxos.com/guides/stablecoin/paxg/mainnet). Stellar: [CAPs](https://github.com/stellar/stellar-protocol/tree/master/core). Prices: Horizon path quotes, KyberSwap and Reflector, 23 December 2026.
