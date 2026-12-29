<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/brand/name-light.svg">
  <img src="apps/web/public/brand/name-dark.svg" alt="Overseas Exchange" width="420">
</picture>

# Overseas

Buy gold and foreign currencies from a Stellar wallet, and own the real token.

**Try it: [overseas.faahhad.com](https://overseas.faahhad.com)**, on testnet. The steps are in [How to run](#how-to-run).

You pay in USDC on Stellar and sign once. Overseas compares the price on every chain where the asset trades, after all fees, and sends the order to the best one. Bought on Stellar, it lands in your Stellar wallet. Bought on Base, it is held in **an account there that only your Stellar wallet can command**. Selling brings USDC back to Stellar. There is no leverage, no pooled vault and no wrapped token.

| Trades on | Assets |
|---|---|
| Stellar and Base | Euro (EURC) |
| Stellar | Rand (ZARZ), US, Mexican and Brazilian treasuries (USTRY, CETES, TESOURO) |
| Base | Gold (PAXG), Swiss franc (ZCHF), Singapore dollar (XSGD), British pound (tGBP) |

## Who it is for

People who already hold dollars on Stellar and want part of their savings in gold, euros, francs or treasuries, without opening an exchange account or learning a second chain. Developers can use the same quotes and orders through [`packages/sdk`](packages/sdk).

## What is new here

One Stellar signature commands an account on another chain. Circle's message carries the money and the order together, and proves which Stellar address sent them. The Base account obeys only that address, so there is no second wallet, wrapped token or operator holding funds.

## Best price

The euro shows why comparing matters. On 25 December 2026, with live mainnet prices and all fees included:

| You pay | On Stellar | On Base | The order goes to |
|---|---|---|---|
| 100 USDC | 93.63 EURC | 93.31 EURC | Stellar |
| 10,000 USDC | 9,337.91 EURC | 9,330.80 EURC | Stellar |
| 50,000 USDC | 46,396.24 EURC | 46,611.12 EURC | Base |

The app shows every price next to the one it picked. An asset can only be sold on the chain where you hold it, and one order goes to one chain. The choice is made in [`best.ts`](apps/web/lib/trade/best.ts).

## Status

| | Testnet | Mainnet |
|---|---|---|
| Stellar route | Works: real testnet swaps through our router contract | Live prices. Orders are switched off |
| Base route | Works: orders fill in real pools on Base Sepolia and the money returns to Stellar ([evidence](docs/SPOT-DESIGN.md#evidence)) | Live quotes from the real pools. No contracts deployed |

Known limits:
- **The contracts have not been audited.** Mainnet deployment is blocked by a flag for that reason.
- Test networks have no real gold or currency tokens. The testnet assets are stand-ins we issued, in pools we funded. They have no value.
- The Base route depends on Circle. If Circle paused or was compromised, those accounts could be stuck or drained. The token issuers can also freeze their tokens.
- Losing the Stellar key means losing the Base account too.

## How an order on Base works

```
Stellar wallet ──sign once──> Gateway ──burn USDC + order──> Circle ──signed message──> Router on Base
                                                                                            │
      USDC back on Stellar <──────────── sale, or a purchase that could not fill ───── your account ── swap
```

1. The [gateway](packages/contracts/gateway/src/lib.rs) burns the USDC through Circle CCTP with the order attached. It works out your Base account address itself, so a tampered website cannot redirect the money.
2. Circle signs a message that includes the Stellar address which authorised the burn. That is the proof of ownership.
3. The [router](packages/evm/src/OrbitRouter.sol) checks the message, creates your [account](packages/evm/src/OrbitAccount.sol) if it is new, and swaps with the minimum you signed.
4. If the price is past that minimum, the order waits. After 5 minutes, a purchase is refunded to your Stellar wallet and a sale is void, so you keep the asset.

A relayer delivers the messages. It cannot change an order. It earns at most the fee you signed, and never more than 2 USDC. If ours stops, anyone can deliver them. The design, its risks and the options we rejected: [docs/SPOT-DESIGN.md](docs/SPOT-DESIGN.md).

## Fees

| Order | Fee |
|---|---|
| Stellar, first 1,000 USDC of an order | Free |
| Stellar, the part above | 0.10% |
| Base, each way | 0.20% plus the network cost, about 2 cents on 23 December 2026 |

An order that does not fill pays no platform fee. A refunded purchase still pays the network cost.

## How to run

Step by step setup and testing: [llm.txt](llm.txt).

Needs [Node](https://nodejs.org) 22.12 or later and [pnpm](https://pnpm.io/installation) 11. No keys, database or environment variables.

```bash
pnpm demo      # installs everything, then opens the app on http://localhost:3000
```

To place an order, there or on the [live app](https://overseas.faahhad.com), with a Stellar wallet such as Varial (formerly Freighter):

1. Choose **Testnet** in your wallet. The app runs on testnet.
2. Connect the wallet and press **Get it** to receive free XLM and USDC.
3. On **Swap**, pay 20 USDC for PAXG and sign once. It takes about 20 to 30 seconds.
4. See it in **Portfolio**, then sell it back.

To also see real mainnet prices and balances, start the app with `NEXT_PUBLIC_NETWORK_SWITCH=true`. A switch then appears at the top. Mainnet orders stay off.

Orders filled on Stellar (GOLD, CETES and smaller EURC orders on testnet) need only the app. Orders filled on Base (PAXG, ZCHF, XSGD, tGBP and larger EURC orders) also need a running relayer, because someone has to deliver the order to Base. If none is running, the order waits. After 5 minutes a purchase can only be refunded to your Stellar wallet, when someone delivers it.

Everything on screen is read from public sources, without keys: Stellar Horizon and RPC, Base RPC, Circle, Kraken (gold and euro charts) and GeckoTerminal (other Base charts). The Spot screen is live: Stellar streams its order book and trades, Kraken streams the gold and euro prices, and the pools on Base are asked every four seconds. On testnet the market shown is still the real one; only the money is for testing. Orders are always quoted from the market that fills them. Chainlink's prices on Base are an independent check: the app warns when a mainnet quote is 1.5% worse, and blocks it at 5%.

### Running a relayer

Optional. Copy [.env.example](.env.example) to `.env.testnet`, add your own test keys, then:

```bash
pnpm --filter @overseas/keeper remote
```

It delivers Base orders. Our hosted one runs `start` instead, which also copies oracle prices to the testnet and needs the owner key of our test oracle. Restart it after a new deployment. It can also run on [Fly.io](https://fly.io) as one small machine without a public address ([fly.toml](fly.toml)). Set the three keys as secrets first, and never run two copies with the same keys.

```bash
fly deploy --ha=false --no-public-ips
```

## Contracts and transactions

All on test networks. Full list: [deployments](deployments). The Base contracts are named `OrbitRouter` and `OrbitAccount` in the code, from the project's first name.

| Contract | Network | Address |
|---|---|---|
| Gateway | Stellar testnet | [`CA72WLU5THP7VYWPPJ77PCFBCW3N5CJMTV33DSOC7QFZC7YZWZV6XPUI`](https://stellar.expert/explorer/testnet/contract/CA72WLU5THP7VYWPPJ77PCFBCW3N5CJMTV33DSOC7QFZC7YZWZV6XPUI) |
| Swap router | Stellar testnet | [`CAICMQWUOI4YGMWAVUA6ZPNBTMPLZUW7T5XDT234TXGLCZNSJB2TOEXM`](https://stellar.expert/explorer/testnet/contract/CAICMQWUOI4YGMWAVUA6ZPNBTMPLZUW7T5XDT234TXGLCZNSJB2TOEXM) |
| Oracle adapter | Stellar testnet | [`CC6QQARPW3DEDPIRZUNZINPIEZE5RLXIALXGHC3O4OKLJPKDRZGHNIEJ`](https://stellar.expert/explorer/testnet/contract/CC6QQARPW3DEDPIRZUNZINPIEZE5RLXIALXGHC3O4OKLJPKDRZGHNIEJ) |
| Order router | Base Sepolia | [`0x587B2132E53ba75Cbff0699A0673a57Df9405324`](https://sepolia.basescan.org/address/0x587B2132E53ba75Cbff0699A0673a57Df9405324) |

| What happened, 23 to 25 December 2026 | On Stellar | On Base |
|---|---|---|
| Bought gold with 10 USDC, 17 seconds | [signed](https://stellar.expert/explorer/testnet/tx/f17c364efe42b626f7aca15eb6f590641d18c4247fba80da550b03f5f17cfbb5) | [filled](https://sepolia.basescan.org/tx/0x7d4ebec18fd522b95494bb1d02eb1af642ab6cd17c17496424c5c7a15b3c9699) |
| Sold it, 9.91 USDC returned, 31 seconds | [signed](https://stellar.expert/explorer/testnet/tx/a042178fa93aabd52c72f57307df27045f838a07948d6504bc027e30f5695cb0), [paid out](https://stellar.expert/explorer/testnet/tx/4437fe3457503c397064ca62738a92967d8c8fd59557389ed3983b2c9be2ebe5) | [sold](https://sepolia.basescan.org/tx/0xd785def5280f33dcfc20757180e4a1fd5e31a7e34c30d278e74ee4cb5c181121) |
| A purchase that could not fill was refunded | [signed](https://stellar.expert/explorer/testnet/tx/21fb49acb5cad0ae3b47eb4e7f461131acb4b75b0aa7e0b80b4d9406ec578598) | [refunded](https://sepolia.basescan.org/tx/0x34650b7ed34ab541529e2fc299227031f0199879d50c95316a66427944d64c01) |
| A new wallet swapped 100 USDC to euros and back, 99.40 returned. One signature also added its euro trustline, using Protocol 26 | [buy](https://stellar.expert/explorer/testnet/tx/e54046c8ad79b7c802fdb72e5462c4bbd76c53f8a38ee44d5497c96d5d4fc472), [sell](https://stellar.expert/explorer/testnet/tx/dd013c22c2d00eaace03be7694bf4489dce91ff3b59f1b3a49ffc805789c9bb8) | |
| Best price sent a 5 USDC euro order to Stellar, 6 seconds | [swapped](https://stellar.expert/explorer/testnet/tx/a3e8cf71c3fb1a32ea309b06f9b0e5826b597db38f45c1d7307be3b17c70a0ef) | |
| And an 80 USDC euro order to Base, 24 seconds | [signed](https://stellar.expert/explorer/testnet/tx/383b7486e82439ef9d9be22104991ba780220c982216cd7235132e023b4c2657) | [filled](https://sepolia.basescan.org/tx/0x714d8f44004c0b7d09f5fa84b3ed7db41d16011c277c7fa4400e108840a39138) |

These orders came from our own test wallets.

## Tests

196 tests: 43 for the Stellar contracts, 32 for the Base contracts, 81 for the app, 25 for the SDK and 15 for the relayers. Another 8 run against a local copy of Base. The app, SDK and relayer tests need only Node. The contracts also need [Rust](https://rustup.rs) and [Foundry](https://getfoundry.sh). `try` places real testnet orders from a new wallet and needs no keys. The two demos need our test keys.

```bash
pnpm test                                   # every package
pnpm --filter @overseas/contracts test       # Stellar contracts
pnpm --filter @overseas/evm test             # Base contracts, including attacks
pnpm --filter @overseas/evm test:fork        # against a local copy of Base with the real Circle contracts and pools
pnpm --filter @overseas/keeper try           # real testnet orders on both routes, no keys
pnpm --filter @overseas/keeper router:demo   # real testnet swaps on Stellar
pnpm --filter @overseas/keeper remote:demo   # real round trip between the two test networks
```

## Layout

| Path | What it is |
|---|---|
| `apps/web` | The app (Next.js) |
| `apps/keeper` | The relayers: orders between Stellar and Base, and oracle prices for testnet |
| `packages/contracts` | Stellar contracts (Rust): `gateway`, `swap-router`, `oracle-adapter`, and a test oracle |
| `packages/evm` | Base contracts (Solidity): router, account, quote lens |
| `packages/sdk` | Quotes, order encoding, tracking and contract clients, shared by the app and relayers |
| `deployments` | Testnet contract addresses and transaction hashes |

### Swap router on Stellar
[`swap-router`](packages/contracts/swap-router/src/lib.rs) splits an order over Soroswap and Aquarius. The whole swap reverts unless the user gets at least the signed minimum, the result is within 3% of the Reflector oracle price, and nothing is left in the contract. With no fresh oracle price (weekends, or assets without a feed) the user must opt in. It can add a missing trustline in the same signature.

## Licence

[MIT](LICENSE)
