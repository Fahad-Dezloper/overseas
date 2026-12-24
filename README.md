# OrbitFX

Buy gold and foreign currencies from a Stellar wallet, and own the real token.

You pay in USDC on Stellar and sign once. If the asset has a good market on Stellar, it lands in your Stellar wallet. If it does not, OrbitFX buys it on Base and holds it in **an account there that only your Stellar wallet can command**. Selling brings USDC back to Stellar. There is no leverage, no pooled vault and no wrapped token.

| Route | Assets |
|---|---|
| Stellar | Euro (EURC), rand (ZARZ), US, Mexican and Brazilian treasuries (USTRY, CETES, TESOURO) |
| Base | Gold (PAXG), Swiss franc (ZCHF), Singapore dollar (XSGD), British pound (tGBP) |

## Status

| | Testnet | Mainnet |
|---|---|---|
| Stellar route | Works: real testnet swaps through our router contract | Live prices. Orders are switched off |
| Base route | Works: orders fill in real pools on Base Sepolia and the money returns to Stellar ([evidence](docs/SPOT-DESIGN.md#evidence)) | Live quotes from the real pools. No contracts deployed |

Known limits:
- **The contracts have not been audited.** Mainnet deployment is blocked by a flag for that reason.
- Test networks have no real gold or currency tokens. The testnet assets are stand-ins we issued, marked as test tokens, in pools we funded.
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

An order that does not fill pays no OrbitFX fee. A refunded purchase still pays the network cost.

## Run it

Needs Node 22 and pnpm 11.

```bash
pnpm install
pnpm --filter @orbitfx/web dev      # http://localhost:3000, no server or keys needed
```

Everything on screen is read from public sources, without keys: Stellar Horizon and RPC, Base RPC, Circle, Binance (gold chart) and GeckoTerminal (other Base charts). Orders are always quoted from the market that fills them. Chainlink's prices on Base are an independent check: the app warns when a mainnet quote is 1.5% worse, and blocks it at 5%. Use the switch at the top for testnet or mainnet. On testnet, the wallet menu gets you test money.

The testnet also needs our two relayers for prices and for orders on Base. Restart them after a new deployment. To run your own, see [.env.example](.env.example), then:

```bash
pnpm --filter @orbitfx/keeper start
```

They can also run on [Fly.io](https://fly.io) as one small machine without a public address ([fly.toml](fly.toml)). Set the three keys as secrets first. Never run two copies with the same keys.

```bash
fly deploy --ha=false --no-public-ips
```

## Tests

```bash
pnpm test                                   # every package
pnpm --filter @orbitfx/contracts test       # Stellar contracts
pnpm --filter @orbitfx/evm test             # Base contracts, including attacks
pnpm --filter @orbitfx/evm test:fork        # against a local copy of Base with the real Circle contracts and pools
pnpm --filter @orbitfx/keeper router:demo   # real testnet swaps on Stellar
pnpm --filter @orbitfx/keeper remote:demo   # real round trip between the two test networks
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
