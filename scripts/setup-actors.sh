#!/usr/bin/env bash
# Create the testnet accounts the backend uses beyond scripts/deploy-testnet.sh:
#   orbitfx-keeper-ch1..3  channel accounts: extra transaction sources so the keeper can submit
#                          several executions at once (fees still go to orbitfx-keeper)
#   orbitfx-bot-1..4       clearly-labelled market-activity bots, each with test USDC
#   orbitfx-faucet         holds test USDC for the API's testnet faucet (POST /faucet)
# Accounts are friendbot-funded and kept in the stellar CLI keystore (~/.config/stellar), never
# in the repo. Safe to re-run: existing identities and trustlines are reused.
#
# Usage: scripts/setup-actors.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NET=testnet
DEPLOY="$ROOT/deployments/testnet.json"
USDC="$(jq -r .contracts.usdc "$DEPLOY")"
ASSET="$(jq -r .usdc_asset "$DEPLOY")"
BOT_USDC=200000000000 # 20,000 USDC per bot
FAUCET_USDC=5000000000000 # 500,000 USDC for the faucet

identity() {
  if ! stellar keys address "$1" >/dev/null 2>&1; then
    stellar keys generate "$1" --network "$NET" --fund >&2
  fi
  stellar keys address "$1"
}

for i in 1 2 3; do
  echo "keeper channel orbitfx-keeper-ch$i $(identity "orbitfx-keeper-ch$i")" >&2
done

for i in 1 2 3 4; do
  id="orbitfx-bot-$i"
  addr="$(identity "$id")"
  stellar tx new change-trust --source-account "$id" --line "$ASSET" --network "$NET" >/dev/null 2>&1 || true
  balance="$(stellar contract invoke --network "$NET" --source-account "$id" --id "$USDC" --send=no -- balance --id "$addr" 2>/dev/null | tr -d '"')"
  if [ "${balance:-0}" -lt "$BOT_USDC" ]; then
    stellar contract invoke --network "$NET" --source-account orbitfx-admin --id "$USDC" -- mint --to "$addr" --amount "$BOT_USDC" >/dev/null 2>&1
  fi
  echo "bot $id $addr" >&2
done

fund_usdc() { # identity, minimum balance in stroops
  local addr
  addr="$(identity "$1")"
  stellar tx new change-trust --source-account "$1" --line "$ASSET" --network "$NET" >/dev/null 2>&1 || true
  balance="$(stellar contract invoke --network "$NET" --source-account "$1" --id "$USDC" --send=no -- balance --id "$addr" 2>/dev/null | tr -d '"')"
  if [ "${balance:-0}" -lt "$2" ]; then
    stellar contract invoke --network "$NET" --source-account orbitfx-admin --id "$USDC" -- mint --to "$addr" --amount "$2" >/dev/null 2>&1
  fi
  echo "$addr"
}

echo "faucet orbitfx-faucet $(fund_usdc orbitfx-faucet "$FAUCET_USDC")" >&2
