import { redirect } from "next/navigation";
import { DEFAULT_MARKET } from "@/lib/markets";

export default function Trade() {
  redirect(`/trade/${DEFAULT_MARKET}`);
}
