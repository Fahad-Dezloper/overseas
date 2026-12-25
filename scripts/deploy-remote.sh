#!/usr/bin/env bash
# Deploy the Base route on test networks: Stellar testnet and Base Sepolia.
#
#   scripts/deploy-remote.sh stellar   gateway on Stellar (works before the router exists: its address is known)
#   scripts/deploy-remote.sh base      router on Base Sepolia (needs a little Base Sepolia ETH)
#   scripts/deploy-remote.sh markets [SYMBOL]   demo tokens and pools, then lists them in the gateway
#
# Needs .env.testnet with BASE_SEPOLIA_KEY and BASE_SEPOLIA_ADDRESS. Results go to deployments/base-sepolia.json.
# To rehearse on a local copy of Base Sepolia, set BASE_SEPOLIA_RPC and REMOTE_DEPLOYMENT.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${REMOTE_DEPLOYMENT:-$ROOT/deployments/base-sepolia.json}"
NET=testnet
ADMIN_ID=orbitfx-admin
RPC="${BASE_SEPOLIA_RPC:-https://sepolia.base.org}"
CCTP=CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP
USDC_ASSET=USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
FORGE="$(command -v forge || echo "$HOME/.foundry/bin/forge")"
CAST="$(command -v cast || echo "$HOME/.foundry/bin/cast")"
set -a; . "$ROOT/.env.testnet"; set +a

put() { python3 - "$OUT" "$@" <<'PY'
import json, sys
path, *pairs = sys.argv[1:]
d = json.load(open(path))
for pair in pairs:
    key, value = pair.split("=", 1)
    node = d
    *parents, last = key.split(".")
    for p in parents: node = node.setdefault(p, {})
    node[last] = value
json.dump(d, open(path, "w"), indent=2); open(path, "a").write("\n")
PY
}
get() { python3 -c "import json,sys; print(json.load(open('$OUT'))[sys.argv[1]] or '')" "$1"; }
address_at() { "$CAST" compute-address "$1" --nonce "$2" | grep -oE '0x[0-9a-fA-F]{40}'; }

deploy_stellar() {
  # The router is the deployer's first contract, and the account code is the router's first.
  local router impl usdc gateway
  router="$(get router)"; [ -n "$router" ] || router="$(address_at "$BASE_SEPOLIA_ADDRESS" 0)"
  impl="$(address_at "$router" 1)"
  usdc="$(stellar contract id asset --asset "$USDC_ASSET" --network $NET)"
  (cd "$ROOT/packages/contracts" && stellar contract build --package gateway >/dev/null)
  gateway="$(stellar contract deploy --network $NET --source-account $ADMIN_ID \
    --wasm "$ROOT/packages/contracts/target/wasm32v1-none/release/gateway.wasm" -- \
    --admin "$(stellar keys address $ADMIN_ID)" --usdc "$usdc" --cctp $CCTP \
    --remote "{\"domain\":6,\"router\":\"${router#0x}\",\"account_implementation\":\"${impl#0x}\"}")"
  put "gateway=$gateway" "router=$router" "accountImplementation=$impl"
  echo "gateway $gateway"
}

deploy_base() {
  local expected; expected="$(get router)"
  (cd "$ROOT/packages/evm" && TREASURY="$BASE_SEPOLIA_ADDRESS" "$FORGE" script script/Deploy.s.sol \
    --rpc-url $RPC --private-key "$BASE_SEPOLIA_KEY" --broadcast --slow)
  # If the address differs, the gateway would send money to accounts nobody controls.
  [ "$("$CAST" code "$expected" --rpc-url $RPC)" != "0x" ] || { echo "router is not at $expected: redeploy the gateway" >&2; exit 1; }
  local impl; impl="$("$CAST" call "$expected" 'accountImplementation()(address)' --rpc-url $RPC)"
  [ "$(echo "$impl" | tr A-F a-f)" = "$(get accountImplementation | tr A-F a-f)" ] || { echo "account implementation mismatch" >&2; exit 1; }
  echo "router $expected"
}

deploy_markets() {
  local only="${1:-}" gateway; gateway="$(get gateway)"
  while read -r symbol decimals price; do
    [ -z "$only" ] || [ "$only" = "$symbol" ] || continue
    local log token pool
    log="$(cd "$ROOT/packages/evm" && SYMBOL=$symbol DECIMALS=$decimals PRICE=$price DEPTH="${DEPTH:-300000000}" "$FORGE" script \
      script/DemoMarkets.s.sol:DemoMarkets --rpc-url $RPC --private-key "$BASE_SEPOLIA_KEY" --broadcast --slow)"
    token="$(echo "$log" | grep -E '^ *token ' | grep -oE '0x[0-9a-fA-F]{40}')"
    pool="$(echo "$log" | grep -E '^ *pool ' | grep -oE '0x[0-9a-fA-F]{40}')"
    put "assets.$symbol.token=$token" "assets.$symbol.pool=$pool"
    stellar contract invoke --network $NET --source-account $ADMIN_ID --id "$gateway" -- \
      set_asset --token "${token#0x}" --pools "[\"${pool#0x}\"]" --max_buy 1000000000 >/dev/null
    echo "$symbol $token pool $pool"
  done <<MARKETS
PAXG 18 3588600000
EURC 6 1069000
ZCHF 18 1155000
XSGD 6 769500
tGBP 18 1280000
MARKETS
}

case "${1:-}" in
  stellar) deploy_stellar ;;
  base) deploy_base ;;
  markets) deploy_markets "${2:-}" ;;
  *) grep '^#  ' "$0"; exit 1 ;;
esac
