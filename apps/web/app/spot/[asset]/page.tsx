import type { Metadata } from "next";
import { SpotView } from "@/components/spot/SpotView";
import { assetOf } from "@/lib/assets";

type Props = { params: Promise<{ asset: string }>; searchParams: Promise<{ type?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { asset } = await params;
  const a = assetOf("mainnet", asset) ?? assetOf("testnet", asset);
  if (!a) return { title: "Spot", robots: { index: false } };
  return {
    title: `${a.code} to USDC: ${a.name} price and chart`,
    description: `Buy and sell ${a.name} (${a.code}) with USDC from your Stellar wallet. See the live price and chart, and get the best price after fees.`,
    alternates: { canonical: `/spot/${a.id}` },
  };
}

export default async function SpotPage({ params, searchParams }: Props) {
  const [{ asset }, { type }] = await Promise.all([params, searchParams]);
  return <SpotView id={asset} limit={type === "limit"} />;
}
