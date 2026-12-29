import type { MetadataRoute } from "next";
import { assetOf, assetsOf } from "@/lib/assets";
import { NETWORK_SWITCH } from "@/lib/config";
import { SITE } from "@/lib/site";

/** Assets that exist only as a demo are left out. */
export default function sitemap(): MetadataRoute.Sitemap {
  const assets = assetsOf(NETWORK_SWITCH ? "mainnet" : "testnet").filter((a) => assetOf("mainnet", a.id));
  return ["/swap", "/portfolio", ...assets.map((a) => `/spot/${a.id}`)].map((path) => ({ url: SITE.url + path }));
}
