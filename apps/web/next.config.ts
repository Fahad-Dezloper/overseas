import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@overseas/sdk"],
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  webpack(cfg) {
    // @overseas/sdk is ESM TypeScript that imports siblings as "./x.js".
    cfg.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"], ".mjs": [".mts", ".mjs"] };
    return cfg;
  },
};

export default config;
