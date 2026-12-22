import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TradeTerminal } from "@/components/trade/TradeTerminal";
import { isMarket, MARKET_META, metaOf } from "@/lib/markets";

export function generateStaticParams() {
  return MARKET_META.map((m) => ({ market: m.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ market: string }> }): Promise<Metadata> {
  const { market } = await params;
  return { title: isMarket(market) ? `${metaOf(market).pair} perpetual` : "Trade" };
}

export default async function TradePage({ params }: { params: Promise<{ market: string }> }) {
  const { market } = await params;
  if (!isMarket(market)) notFound();
  return <TradeTerminal market={market.toUpperCase()} />;
}
