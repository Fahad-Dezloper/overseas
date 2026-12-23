import type { Metadata } from "next";
import { SpotView } from "@/components/spot/SpotView";
import { assetOf } from "@/lib/assets";

type Props = { params: Promise<{ asset: string }>; searchParams: Promise<{ type?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { asset } = await params;
  const a = assetOf("mainnet", asset) ?? assetOf("testnet", asset);
  return { title: a ? `${a.code} to USDC` : "Spot" };
}

export default async function SpotPage({ params, searchParams }: Props) {
  const [{ asset }, { type }] = await Promise.all([params, searchParams]);
  return <SpotView id={asset} limit={type === "limit"} />;
}
