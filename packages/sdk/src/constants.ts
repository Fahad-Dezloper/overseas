/** Fixed-point conventions shared with the contracts (`packages/contracts/fx-math`). */

/** Prices: asset priced in USD with 14 decimals. */
export const PRICE_DECIMALS = 14;
export const PRICE_SCALE = 10n ** 14n;
/** USDC (SEP-41 / Stellar Asset Contract) amounts have 7 decimals. */
export const USDC_DECIMALS = 7;
export const USDC_SCALE = 10n ** 7n;
/** Basis points: 10_000 = 100%. */
export const BPS = 10_000n;
/** Per-second borrow and funding rates are scaled by 1e18. */
export const RATE_SCALE = 10n ** 18n;
/** Seconds in a 365-day year, as used by the contracts' rate bounds. */
export const YEAR = 31_536_000n;
/** Reflector (and the testnet oracle) publish one round every 300 seconds. */
export const ORACLE_RESOLUTION = 300;

export const NETWORKS = {
  testnet: {
    rpcUrl: "https://soroban-testnet.stellar.org",
    horizonUrl: "https://horizon-testnet.stellar.org",
    passphrase: "Test SDF Network ; September 2015",
  },
  mainnet: {
    rpcUrl: "https://mainnet.sorobanrpc.com",
    horizonUrl: "https://horizon.stellar.org",
    passphrase: "Public Global Stellar Network ; September 2015",
  },
} as const;
