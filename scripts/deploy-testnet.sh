#!/usr/bin/env bash
# Deploy OrbitFX to Stellar testnet.
#
# Creates (or reuses) friendbot-funded identities in the stellar CLI keystore, issues a test USDC
# asset and deploys its Stellar Asset Contract, deploys test-oracle, oracle-adapter and exchange,
# configures the five v1 markets and writes every contract ID and transaction hash to
# deployments/testnet.json.
#
# Testnet only. Secret keys stay in the stellar CLI keystore (~/.config/stellar), never in the repo.
#
# Usage: scripts/deploy-testnet.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NET=testnet
OUT="$ROOT/deployments/testnet.json"
WASM="$ROOT/packages/contracts/target/wasm32v1-none/release"
TXLOG="$(mktemp)"
trap 'rm -f "$TXLOG"' EXIT

ADMIN_ID=orbitfx-admin
LP_ID=orbitfx-lp
TRADER_ID=orbitfx-trader
KEEPER_ID=orbitfx-keeper

log() { printf '\n==> %s\n' "$*" >&2; }

# Run a stellar CLI command, echo its stdout, and record the transaction hash under a label.
tx() {
  local label="$1"; shift
  local err out hash
  err="$(mktemp)"
  if ! out="$("$@" 2>"$err")"; then
    cat "$err" >&2
    rm -f "$err"
    return 1
  fi
  hash="$(grep -oE '[0-9a-f]{64}' "$err" | tail -1 || true)"
  [ -n "$hash" ] && printf '%s %s\n' "$label" "$hash" >>"$TXLOG"
  rm -f "$err"
  printf '%s' "$out"
}

identity() {
  if ! stellar keys address "$1" >/dev/null 2>&1; then
    stellar keys generate "$1" --network "$NET" --fund >&2
  else
    stellar keys fund "$1" --network "$NET" >/dev/null 2>&1 || true
  fi
  stellar keys address "$1"
}

invoke() {
  local label="$1" source="$2" id="$3"; shift 3
  tx "$label" stellar contract invoke --network "$NET" --source-account "$source" --id "$id" -- "$@"
}

log "Building contracts"
(cd "$ROOT/packages/contracts" && stellar contract build >/dev/null)

log "Identities"
ADMIN="$(identity $ADMIN_ID)"
LP="$(identity $LP_ID)"
TRADER="$(identity $TRADER_ID)"
KEEPER="$(identity $KEEPER_ID)"
echo "admin $ADMIN" >&2

log "Test USDC (classic asset issued by admin + Stellar Asset Contract)"
ASSET="USDC:$ADMIN"
USDC="$(stellar contract id asset --asset "$ASSET" --network "$NET")"
if ! stellar contract info interface --id "$USDC" --network "$NET" >/dev/null 2>&1; then
  tx usdc_sac_deploy stellar contract asset deploy --asset "$ASSET" --source-account $ADMIN_ID --network "$NET" >/dev/null
fi
for who in $LP_ID $TRADER_ID $KEEPER_ID; do
  tx "trustline_$who" stellar tx new change-trust --source-account "$who" --line "$ASSET" --network "$NET" >/dev/null
done
invoke mint_lp $ADMIN_ID "$USDC" mint --to "$LP" --amount 10000000000000 >/dev/null      # 1,000,000 USDC
invoke mint_trader $ADMIN_ID "$USDC" mint --to "$TRADER" --amount 100000000000 >/dev/null # 10,000 USDC

log "Contracts"
ORACLE="$(tx deploy_test_oracle stellar contract deploy --network "$NET" --source-account $ADMIN_ID \
  --wasm "$WASM/test_oracle.wasm" -- --admin "$ADMIN" --base '{"Other":"USD"}' --decimals 14 --resolution 300)"
ADAPTER="$(tx deploy_oracle_adapter stellar contract deploy --network "$NET" --source-account $ADMIN_ID \
  --wasm "$WASM/oracle_adapter.wasm" -- --admin "$ADMIN")"
EXCHANGE="$(tx deploy_exchange stellar contract deploy --network "$NET" --source-account $ADMIN_ID \
  --wasm "$WASM/exchange.wasm" -- --admin "$ADMIN" --usdc "$USDC" --adapter "$ADAPTER")"
echo "oracle $ORACLE  adapter $ADAPTER  exchange $EXCHANGE" >&2

# market | fx_hours | max_leverage | open/close bps | maintenance bps | liquidation bps | max OI per side (USDC)
#        | borrow APR at full utilisation | funding APR at full skew
MARKETS="
XLM false 10 8 100 50 250000 10 50
EUR true 25 3 50 25 250000 10 50
XAU true 20 5 50 25 250000 10 50
MXN true 10 5 100 50 100000 15 50
ARS true 3 10 500 250 50000 30 100
"
RATE_SCALE=1000000000000000000
YEAR=31536000

log "Markets"
while read -r m fx lev fee mm liq oi borrow funding; do
  [ -z "$m" ] && continue
  invoke "adapter_market_$m" $ADMIN_ID "$ADAPTER" set_market --market "$m" \
    --primary "{\"oracle\":\"$ORACLE\",\"asset\":{\"Other\":\"$m\"}}" --check '[]' \
    --strict_check false --max_age 900 --max_deviation_bps 100 --fx_hours "$fx" >/dev/null
  borrow_rate=$(python3 -c "print($RATE_SCALE * $borrow // 100 // $YEAR)")
  funding_rate=$(python3 -c "print($RATE_SCALE * $funding // 100 // $YEAR)")
  cfg=$(cat <<JSON
{"max_leverage":$lev,"min_collateral":"100000000","open_fee_bps":$fee,"close_fee_bps":$fee,
 "maintenance_margin_bps":$mm,"liquidation_fee_bps":$liq,"max_oi_long":"${oi}0000000","max_oi_short":"${oi}0000000",
 "borrow_rate":"$borrow_rate","funding_factor":"$funding_rate","max_profit_bps":90000,"enabled":true}
JSON
)
  invoke "exchange_market_$m" $ADMIN_ID "$EXCHANGE" set_market --market "$m" --cfg "$cfg" >/dev/null
  echo "  $m configured" >&2
done <<<"$MARKETS"

log "Writing $OUT"
mkdir -p "$(dirname "$OUT")"
python3 - "$OUT" "$TXLOG" <<PY
import json, sys, datetime
out, txlog = sys.argv[1], sys.argv[2]
txs = {}
for line in open(txlog):
    label, h = line.split()
    txs[label] = h
data = {
    "network": "testnet",
    "rpc": "https://soroban-testnet.stellar.org",
    "passphrase": "Test SDF Network ; September 2015",
    "deployed_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "contracts": {
        "usdc": "$USDC",
        "test_oracle": "$ORACLE",
        "oracle_adapter": "$ADAPTER",
        "exchange": "$EXCHANGE",
    },
    "usdc_asset": "$ASSET",
    "accounts": {"admin": "$ADMIN", "lp": "$LP", "trader": "$TRADER", "keeper": "$KEEPER"},
    "markets": ["XLM", "EUR", "XAU", "MXN", "ARS"],
    "deploy_txs": txs,
}
json.dump(data, open(out, "w"), indent=2)
open(out, "a").write("\n")
PY
log "Done. Explorer: https://stellar.expert/explorer/testnet/contract/$EXCHANGE"
