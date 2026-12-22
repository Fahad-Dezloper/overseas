#!/usr/bin/env bash
# End-to-end run of the OrbitFX contracts on Stellar testnet (after scripts/deploy-testnet.sh):
#   1. seed an oracle round for every market
#   2. LP deposits into the vault
#   3. trader requests a 20x long on EUR/USD; the next oracle round is published; keeper executes
#   4. trader requests a close; next round; keeper executes (profit paid from the vault)
#   5. trader opens a 19x long on gold; gold drops 6%; keeper liquidates
# Transaction hashes are added to deployments/testnet.json under "e2e".
#
# Seed prices are fixed reference values; the keeper's price relayer (apps/keeper) replaces them
# with live Reflector mainnet rounds.
#
# Usage: scripts/e2e-testnet.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NET=testnet
DEPLOY="$ROOT/deployments/testnet.json"
TXLOG="$(mktemp)"
trap 'rm -f "$TXLOG"' EXIT

[ -f "$DEPLOY" ] || { echo "run scripts/deploy-testnet.sh first" >&2; exit 1; }
j() { jq -r "$1" "$DEPLOY"; }
EXCHANGE="$(j .contracts.exchange)"
ORACLE="$(j .contracts.test_oracle)"
LP="$(j .accounts.lp)"
TRADER="$(j .accounts.trader)"
KEEPER="$(j .accounts.keeper)"

log() { printf '\n==> %s\n' "$*" >&2; }

# Run a stellar contract invocation; echo its result and record the transaction hash.
invoke() {
  local label="$1" source="$2" id="$3"; shift 3
  local err out hash
  err="$(mktemp)"
  if ! out="$(stellar contract invoke --network "$NET" --source-account "$source" --id "$id" -- "$@" 2>"$err")"; then
    cat "$err" >&2
    rm -f "$err"
    return 1
  fi
  hash="$(grep -oE '[0-9a-f]{64}' "$err" | tail -1 || true)"
  [ -n "$hash" ] && printf '%s %s\n' "$label" "$hash" >>"$TXLOG"
  rm -f "$err"
  printf '%s' "$out"
}

view() {
  local id="$1"; shift
  stellar contract invoke --network "$NET" --source-account orbitfx-keeper --id "$id" --send=no -- "$@" 2>/dev/null
}

# Prices: asset in USD with 14 decimals (plain variables: macOS ships bash 3.2).
P_XLM=12000000000000          # 0.12
P_EUR=108000000000000         # 1.08
P_XAU=265000000000000000      # 2650
P_MXN=5550000000000           # 0.0555 (USD/MXN ≈ 18.0)
P_ARS=69000000000             # 0.00069 (USD/ARS ≈ 1450)

# Publish one oracle round for every market at the current time (strictly after earlier requests).
round() {
  local label="$1"
  sleep 7
  local ts updates=""
  ts="$(date +%s)"
  for m in XLM EUR XAU MXN ARS; do
    local var="P_$m"
    updates="${updates}[{\"Other\":\"$m\"},\"${!var}\"],"
  done
  invoke "$label" orbitfx-admin "$ORACLE" set_prices --updates "[${updates%,}]" --timestamp "$ts" >/dev/null
  echo "  round @ $ts  EUR $P_EUR  XAU $P_XAU" >&2
}

log "1. Seed oracle round"
round seed_prices

log "2. LP deposits 500,000 USDC"
shares="$(invoke lp_deposit orbitfx-lp "$EXCHANGE" deposit --from "$LP" --amount 5000000000000)"
echo "  shares $shares" >&2

log "3. Trader: 20x long EUR/USD (100 USDC collateral, 2,000 notional)"
order="$(invoke request_open_eur orbitfx-trader "$EXCHANGE" request_open --trader "$TRADER" --market EUR \
  --is_long true --collateral 1000000000 --size 20000000000 --acceptable_price 110000000000000 --tp 0 --sl 0 | tr -d '"')"
echo "  order $order" >&2
P_EUR=108200000000000 # next round: 1.0820
round round_fill_eur
res="$(invoke execute_open_eur orbitfx-keeper "$EXCHANGE" execute_open --executor "$KEEPER" --order_id "$order")"
echo "  $res" >&2
eur_pos="$(echo "$res" | jq -r '.Opened // empty')"
[ -n "$eur_pos" ] || { echo "order was not filled: $res" >&2; exit 1; }

log "4. Close EUR position $eur_pos"
invoke request_close_eur orbitfx-trader "$EXCHANGE" request_close --position_id "$eur_pos" --acceptable_price 0 >/dev/null
P_EUR=108800000000000 # EUR +0.55%: about +11 USDC on 2,000 notional
round round_close_eur
res="$(invoke execute_close_eur orbitfx-keeper "$EXCHANGE" execute_close --executor "$KEEPER" --position_id "$eur_pos")"
echo "  payout $res" >&2

log "5. Liquidation: 19x long gold"
order="$(invoke request_open_xau orbitfx-trader "$EXCHANGE" request_open --trader "$TRADER" --market XAU \
  --is_long true --collateral 1000000000 --size 18900000000 --acceptable_price 300000000000000000 --tp 0 --sl 0 | tr -d '"')"
round round_fill_xau
res="$(invoke execute_open_xau orbitfx-keeper "$EXCHANGE" execute_open --executor "$KEEPER" --order_id "$order")"
xau_pos="$(echo "$res" | jq -r '.Opened // empty')"
[ -n "$xau_pos" ] || { echo "order was not filled: $res" >&2; exit 1; }
echo "  position $xau_pos" >&2
P_XAU=249100000000000000 # gold -6%
round round_crash_xau
echo "  health $(view "$EXCHANGE" health --position_id "$xau_pos")" >&2
reward="$(invoke liquidate_xau orbitfx-keeper "$EXCHANGE" liquidate --liquidator "$KEEPER" --position_id "$xau_pos")"
echo "  liquidator reward $reward" >&2

log "Vault after the run"
vault="$(view "$EXCHANGE" vault)"
echo "  $vault" >&2

python3 - "$DEPLOY" "$TXLOG" "$eur_pos" "$xau_pos" "$vault" <<'PY'
import json, sys, datetime
path, txlog, eur_pos, xau_pos, vault = sys.argv[1:6]
data = json.load(open(path))
data["e2e"] = {
    "ran_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "eur_position": int(eur_pos),
    "xau_position_liquidated": int(xau_pos),
    "vault_after": json.loads(vault),
    "txs": dict(line.split() for line in open(txlog)),
}
json.dump(data, open(path, "w"), indent=2)
open(path, "a").write("\n")
PY
log "Done. Hashes written to deployments/testnet.json"
