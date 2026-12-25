#!/usr/bin/env bash
# Deploy the price side of Overseas to Stellar testnet: accounts, the test oracle that receives real mainnet
# prices, and the adapter the swap router reads them through. Then run scripts/deploy-router.sh.
#
# Testnet only. Secret keys stay in the stellar CLI keystore, never in the repo.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NET=testnet
OUT="$ROOT/deployments/testnet.json"
WASM="$ROOT/packages/contracts/target/wasm32v1-none/release"
TXLOG="$(mktemp)"
trap 'rm -f "$TXLOG"' EXIT

ADMIN_ID=orbitfx-admin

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
for id in orbitfx-trader orbitfx-keeper orbitfx-demo-mm; do identity $id >/dev/null; done
ISSUER="$(identity orbitfx-demo-issuer)"
echo "admin $ADMIN" >&2

log "Contracts"
ORACLE="$(tx deploy_test_oracle stellar contract deploy --network "$NET" --source-account $ADMIN_ID \
  --wasm "$WASM/test_oracle.wasm" -- --admin "$ADMIN" --base '{"Other":"USD"}' --decimals 14 --resolution 300)"
ADAPTER="$(tx deploy_oracle_adapter stellar contract deploy --network "$NET" --source-account $ADMIN_ID \
  --wasm "$WASM/oracle_adapter.wasm" -- --admin "$ADMIN")"
echo "oracle $ORACLE  adapter $ADAPTER" >&2

log "Prices"
for m in EUR XAU; do
  invoke "adapter_market_$m" $ADMIN_ID "$ADAPTER" set_market --market "$m" \
    --primary "{\"oracle\":\"$ORACLE\",\"asset\":{\"Other\":\"$m\"}}" --check '[]' \
    --strict_check false --max_age 900 --max_deviation_bps 100 --fx_hours true >/dev/null
done

log "Writing $OUT"
python3 - "$OUT" "$TXLOG" "$ORACLE" "$ADAPTER" "$ISSUER" <<'PY'
import datetime, json, sys
out, txlog, oracle, adapter, issuer = sys.argv[1:]
data = {
    "network": "testnet",
    "deployed_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "contracts": {"test_oracle": oracle, "oracle_adapter": adapter},
    "usdc_asset": "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    "deploy_txs": dict(line.split() for line in open(txlog)),
    "router": {"issuer": issuer},
}
json.dump(data, open(out, "w"), indent=2)
open(out, "a").write("\n")
PY
log "Done. Next: scripts/deploy-router.sh"
