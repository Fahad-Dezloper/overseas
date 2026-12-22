#!/usr/bin/env bash
# Regenerate the typed TypeScript contract clients in packages/sdk/src/generated from the built
# WASMs (run `stellar contract build` in packages/contracts first). Uses the generator shipped with
# @stellar/stellar-sdk, which replaces the deprecated `stellar contract bindings typescript`.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WASM="$ROOT/packages/contracts/target/wasm32v1-none/release"
OUT="$ROOT/packages/sdk/src/generated"
GEN="$ROOT/packages/sdk/node_modules/.bin/stellar-js"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

for c in exchange oracle_adapter test_oracle swap_router; do
  "$GEN" generate --wasm "$WASM/$c.wasm" --output-dir "$TMP/$c" --contract-name "$c" --overwrite >/dev/null
  rm -rf "${OUT:?}/$c"
  mkdir -p "$OUT/$c"
  cp "$TMP/$c/src/"*.ts "$OUT/$c/"
  echo "generated $OUT/$c"
done
