# OrbitFX

FX and gold perpetuals on Stellar. Deposit USDC, go long or short EUR, gold, MXN, ARS or XLM, priced by Reflector. A USDC vault takes the other side of every trade.

Status and phases: [docs/PLAN.md](docs/PLAN.md)

## Layout (Turborepo)
- `packages/contracts`: Soroban contracts (Rust)
- `packages/sdk`: shared market config and contract client
- `apps/keeper`: order executor, liquidator, testnet price relayer, arbitrage scanner
- `apps/api`: indexer and REST/WebSocket API
- `apps/web`: Next.js trading terminal

## Contracts
Four Soroban contracts in `packages/contracts`:

| Crate | What it does |
|---|---|
| `fx-math` | fixed-point math (14-decimal prices, 7-decimal USDC), rounding always in the vault's favour, SEP-40 types |
| `test-oracle` | Reflector-compatible oracle we write to (tests, and the testnet price relayer) |
| `oracle-adapter` | one safe price per market: staleness, future timestamps, cross-feed deviation, weekend FX close, `quote_after` |
| `exchange` | USDC vault (LP shares, cooldown withdrawals), two-step orders, positions, borrow + funding fees, liquidations, TP/SL |

How the exchange stays safe with 5-minute oracle rounds:
- **Two-step orders.** `request_open` escrows collateral and records the time; anyone can call `execute_open`, which fills at the first oracle round *after* the request. Nobody can see the fill price in advance, so the executor is permissionless. Slippage, a closed market or a pause refund the order instead of leaving it stuck.
- **Solvent by construction.** Each position's profit is capped (900% of collateral by default) and that cap is reserved in the vault; new positions and LP withdrawals can't eat into the reserve.
- **Exact vault valuation.** Share price = vault assets − traders' unrealised PnL, computed per market side from total size and Σ size/entry, with losses counted only up to collateral. A virtual share offset blocks the first-depositor attack.
- **Fees.** Open/close fee (protocol share configurable), a borrow fee that scales with open-interest utilisation, and skew-based funding (the bigger side pays the smaller side; the difference goes to the vault).
- **Liquidations and TP/SL** are permissionless and use the latest oracle round; TP/SL only trigger on rounds published after they were set.

```bash
cd packages/contracts
cargo test --workspace        # unit, integration and randomised invariant tests
cargo clippy --workspace --all-targets -- -D warnings
stellar contract build        # then `cargo test -p exchange budget -- --nocapture` prints resource use
```

### Testnet
```bash
scripts/deploy-testnet.sh     # identities (friendbot), test USDC + SAC, oracle, adapter, exchange, 5 markets
scripts/e2e-testnet.sh        # oracle round → LP deposit → 20x EUR long → close → gold long → liquidation
```
Contract IDs and every transaction hash are in [`deployments/testnet.json`](deployments/testnet.json). Exchange: [`CBXSGNC6…C3YSD`](https://stellar.expert/explorer/testnet/contract/CBXSGNC6BZUPBGCLU63BAEEBXPXQHYJ7WH4CBL34WMUU7DBIUPAC3YSD).
