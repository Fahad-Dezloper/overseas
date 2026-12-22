import Link from "next/link";
import { KeyStats } from "@/components/home/KeyStats";
import { MarketsTable } from "@/components/home/MarketsTable";
import { DEFAULT_MARKET } from "@/lib/markets";

const WHY = [
  { title: "Reflector oracles", body: "Stellar's native oracle publishes FX, gold and crypto prices every 5 minutes. Every fill, liquidation and TP/SL uses those rounds, checked for staleness and cross-feed deviation." },
  { title: "Native USDC", body: "Circle issues USDC directly on Stellar, and CCTP moves it in from other chains. Margin, PnL and payouts are all USDC." },
  { title: "Path payments", body: "One atomic operation converts USDC into EURC, tokenised gold or CETES through Stellar's order books and AMMs. Take delivery of what you traded." },
  { title: "Passkeys", body: "Soroban verifies secp256r1 signatures, so a smart account can sign with Face ID or a fingerprint instead of a seed phrase." },
  { title: "Fee sponsorship", body: "Fee-bump transactions let another account pay the network fee, so an app can sponsor its users and they never need to hold XLM." },
  { title: "Composable DeFi", body: "Blend lending, Soroswap and Aquarius pools live on the same ledger, a few cents and five seconds away." },
];

export default function Home() {
  return (
    <div className="page home">
      <section className="hero">
        <h1>Gold and FX perpetuals, settled in USDC on Stellar.</h1>
        <p>Go long or short gold, the euro, the Mexican and Argentine peso, and XLM with up to 25x leverage. Prices come from Reflector, Stellar&apos;s on-chain oracle.</p>
        <div className="row" style={{ gap: 8, marginTop: 16 }}>
          <Link href={`/trade/${DEFAULT_MARKET}`} className="btn primary lg">
            Open the terminal
          </Link>
          <Link href="/arb" className="btn lg">
            Arbitrage scanner
          </Link>
        </div>
      </section>

      <KeyStats />

      <section className="col" style={{ gap: 8 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 className="section-title">Markets</h2>
          <span className="faint" style={{ fontSize: 11 }}>
            FX and gold: Sun 21:00 to Fri 21:00 UTC · XLM: 24/7
          </span>
        </div>
        <MarketsTable />
      </section>

      <section className="col" style={{ gap: 8 }}>
        <h2 className="section-title">Why Stellar</h2>
        <div className="why-grid">
          {WHY.map((w) => (
            <div key={w.title} className="why">
              <div className="why-title">{w.title}</div>
              <p>{w.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="callout disclosure" role="note">
        <strong>Testnet disclosure.</strong> OrbitFX runs on Stellar testnet with test USDC; nothing here is real money. Oracle prices are live mainnet Reflector rounds relayed to testnet. To keep
        markets active, a few keeper-run bot accounts trade on testnet; their fills are labelled <span className="tag">bot</span> everywhere they appear.
      </section>
    </div>
  );
}
