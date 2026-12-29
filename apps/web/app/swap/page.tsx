import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import { SwapView } from "./SwapView";

export const metadata: Metadata = { title: { absolute: SITE.title } };

export default function SwapPage() {
  return <SwapView />;
}
