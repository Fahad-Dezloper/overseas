import type { Metadata } from "next";
import { ArbView } from "./ArbView";

export const metadata: Metadata = { title: "Arbitrage" };

export default function ArbPage() {
  return <ArbView />;
}
