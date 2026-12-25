"use client";
import { useRef, useState } from "react";
import type { Asset } from "@/lib/assets";
import { TIMEFRAMES, type Timeframe } from "@/lib/horizon";
import { Candles, Expand, Line } from "../ui/icons";
import { AboutCard } from "./AboutCard";
import { DepthChart } from "./DepthChart";
import { SpotChart } from "./SpotChart";

const VIEWS = { chart: "Chart", depth: "Depth", info: "Market info" };
type View = keyof typeof VIEWS;

export function ChartPanel({ asset }: { asset: Asset }) {
  const [view, setView] = useState<View>("chart");
  const [tf, setTf] = useState<Timeframe>(TIMEFRAMES[0]);
  const [line, setLine] = useState(false);
  const [averages, setAverages] = useState(true);
  const box = useRef<HTMLElement>(null);
  const expand = () => void (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen());
  return (
    <section ref={box} className="card chart-panel" aria-label={`${asset.code} chart`}>
      <div className="card-tabs">
        <div className="tabs pills small" role="group" aria-label="View">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>
              {VIEWS[v]}
            </button>
          ))}
        </div>
      </div>
      {view === "chart" && (
        <>
          <div className="chart-tools">
            <div className="tool-group" role="group" aria-label="Bar length">
              {TIMEFRAMES.map((t) => (
                <button key={t.id} aria-pressed={t.id === tf.id} onClick={() => setTf(t)}>
                  {t.id}
                </button>
              ))}
            </div>
            <span className="tool-rule" />
            <div className="tool-group" role="group" aria-label="Chart style">
              <button aria-pressed={!line} aria-label="Candles" onClick={() => setLine(false)}>
                <Candles size={17} />
              </button>
              <button aria-pressed={line} aria-label="Line" onClick={() => setLine(true)}>
                <Line size={17} />
              </button>
            </div>
            <span className="tool-rule" />
            <div className="tool-group">
              <button aria-pressed={averages} aria-label="Moving averages" onClick={() => setAverages((v) => !v)}>
                MA
              </button>
            </div>
            <div className="tool-group push">
              <button aria-label="Full screen" onClick={expand}>
                <Expand size={16} />
              </button>
            </div>
          </div>
          <SpotChart asset={asset} tf={tf} line={line} averages={averages} />
        </>
      )}
      {view === "depth" && <DepthChart asset={asset} />}
      {view === "info" && <AboutCard asset={asset} />}
    </section>
  );
}
