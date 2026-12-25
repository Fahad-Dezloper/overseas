#!/usr/bin/env bash
# Deploy the swap router to Stellar testnet and list the demo assets.
#
# Needs a finished scripts/deploy-testnet.sh. Adds the router, the venues and every transaction hash to
# deployments/testnet.json. Create the pools afterwards: pnpm --filter @overseas/keeper router:demo
#
# Testnet only. Usage: scripts/deploy-router.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NET=testnet
OUT="$ROOT/deployments/testnet.json"
ADMIN_ID=orbitfx-admin
WASM="$ROOT/packages/contracts/target/wasm32v1-none/release/swap_router.wasm"
TXLOG="$(mktemp)"
trap 'rm -f "$TXLOG"' EXIT

# Published by the projects: github.com/soroswap/core (public/testnet.contracts.json) and
# docs.aqua.network (Addresses & networks).
SOROSWAP=CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD
AQUARIUS=CBCFTQSPDBAIZ6R6PJQKSQWKNKWH2QIV3I4J72SHWBIK3ADRRAM5A6GD

read_json() { python3 -c "import json,sys; d=json.load(open('$OUT'));
for k in sys.argv[1].split('.'): d=d[k]
print(d)" "$1"; }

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

(cd "$ROOT/packages/contracts" && stellar contract build --package swap-router >/dev/null)
ADMIN="$(stellar keys address $ADMIN_ID)"
USDC="$(stellar contract id asset --asset "$(read_json usdc_asset)" --network "$NET")"
ADAPTER="$(read_json contracts.oracle_adapter)"
ISSUER="$(read_json router.issuer)"

ROUTER="$(tx deploy_swap_router stellar contract deploy --network "$NET" --source-account $ADMIN_ID --wasm "$WASM" -- \
  --admin "$ADMIN" --usdc "$USDC" --adapter "$ADAPTER" --soroswap "$SOROSWAP" --aquarius "$AQUARIUS")"
echo "router $ROUTER" >&2

# code | oracle market | how far below the oracle a swap may settle. CETES has no price feed.
TOKENS=""
while read -r code market gap; do
  sac="$(stellar contract id asset --asset "$code:$ISSUER" --network "$NET")"
  if ! stellar contract info interface --id "$sac" --network "$NET" >/dev/null 2>&1; then
    tx "sac_$code" stellar contract asset deploy --asset "$code:$ISSUER" --source-account $ADMIN_ID --network "$NET" >/dev/null
  fi
  args=(--token "$sac" --max_gap_bps "$gap")
  [ "$market" != "-" ] && args+=(--market "\"$market\"")
  tx "list_$code" stellar contract invoke --network "$NET" --source-account $ADMIN_ID --id "$ROUTER" -- set_token "${args[@]}" >/dev/null
  TOKENS="$TOKENS $code=$sac"
  echo "listed $code $sac" >&2
done <<LIST
EURC EUR 300
GOLD XAU 300
CETES - 300
LIST

python3 - "$OUT" "$TXLOG" "$ROUTER" "$USDC" "$SOROSWAP" "$AQUARIUS" $TOKENS <<'PY'
import json, sys
out, txlog, router, usdc, soroswap, aquarius, *tokens = sys.argv[1:]
d = json.load(open(out))
d["contracts"].update(swap_router=router, usdc=usdc)
d["router"] = {
    "note": "Routes through the public testnet deployments of Soroswap and Aquarius. Tokens are demo assets.",
    "issuer": d["router"]["issuer"],
    "soroswap": soroswap,
    "aquarius": aquarius,
    "tokens": dict(t.split("=") for t in tokens),
    "pools": {},
    "txs": dict(line.split() for line in open(txlog)),
}
json.dump(d, open(out, "w"), indent=2)
open(out, "a").write("\n")
PY
echo "Done. https://stellar.expert/explorer/testnet/contract/$ROUTER" >&2
