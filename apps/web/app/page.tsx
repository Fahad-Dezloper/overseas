import { MARKETS } from "@orbitfx/sdk";
// Placeholder. The pro trading terminal is built in Phase 4 (see docs/PLAN.md).
export default function Home() {
  return (<main><h1>OrbitFX</h1><ul>{MARKETS.map((m) => <li key={m.id}>{m.id}</li>)}</ul></main>);
}
