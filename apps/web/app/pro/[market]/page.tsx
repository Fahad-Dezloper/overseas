import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProTerminal } from "@/components/pro/ProTerminal";
import { PRO_MARKETS, proMarket } from "@/lib/pro/markets";

export function generateStaticParams() {
  return PRO_MARKETS.map((m) => ({ market: m.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ market: string }> }): Promise<Metadata> {
  const m = proMarket((await params).market);
  return { title: m ? `${m.pair} live` : "Pro" };
}

export default async function ProPage({ params }: { params: Promise<{ market: string }> }) {
  const m = proMarket((await params).market);
  if (!m) notFound();
  return <ProTerminal key={m.id} market={m} />;
}
