"use client";
import { CandlestickSeries, createChart, LineStyle, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { useFeedStatus } from "@/hooks/usePro";
import { fetchCandles, onCandle, type Candle } from "@/lib/pro/feed";
import type { ProMarket } from "@/lib/pro/markets";
import { seriesColors, themeOptions } from "../ui/chartTheme";

const TIMEFRAMES = [
  { id: "5m", sec: 300 },
  { id: "15m", sec: 900 },
  { id: "1h", sec: 3600 },
  { id: "4h", sec: 14_400 },
  { id: "1d", sec: 86_400 },
];

const bar = (c: Candle) => ({ ...c, time: c.time as UTCTimestamp });

export function ProChart({ market }: { market: ProMarket }) {
  const [tf, setTf] = useState(TIMEFRAMES[1]!);
  const [state, setState] = useState<"loading" | "ready" | string>("loading");
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const offline = useFeedStatus() === "offline";

  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, { autoSize: true, ...themeOptions(), handleScroll: { vertTouchDrag: false } });
    const s = c.addSeries(CandlestickSeries, { ...seriesColors(), priceFormat: { type: "price", precision: market.dp, minMove: 10 ** -market.dp }, priceLineStyle: LineStyle.Dotted });
    chart.current = c;
    series.current = s;
    const onTheme = () => {
      c.applyOptions(themeOptions());
      s.applyOptions(seriesColors());
    };
    window.addEventListener("orbitfx-theme", onTheme);
    return () => {
      window.removeEventListener("orbitfx-theme", onTheme);
      c.remove();
      chart.current = series.current = null;
    };
  }, [market.dp]);

  // History first, then the stream updates the last bar. Runs again after a reconnect to fill the gap.
  useEffect(() => {
    if (offline) return;
    let stop = () => {};
    let cancelled = false;
    setState("loading");
    fetchCandles(market.coin, tf.id, tf.sec)
      .then((rows) => {
        if (cancelled || !series.current) return;
        series.current.setData(rows.map(bar));
        chart.current?.timeScale().scrollToRealTime();
        setState("ready");
        let last = rows.at(-1)?.time ?? 0;
        stop = onCandle(market.coin, tf.id, (c) => {
          if (c.time < last) return;
          last = c.time;
          series.current?.update(bar(c));
        });
      })
      .catch((e: unknown) => !cancelled && setState(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
      stop();
    };
  }, [market.coin, tf, offline]);

  return (
    <div className="panel chart-panel">
      <div className="panel-head" style={{ gap: 12 }}>
        <div className="chips" style={{ flexWrap: "nowrap" }} role="group" aria-label="Timeframe">
          {TIMEFRAMES.map((t) => (
            <button key={t.id} className="chip" aria-pressed={t.id === tf.id} onClick={() => setTf(t)}>
              {t.id}
            </button>
          ))}
        </div>
        <span className="faint hide-sm" style={{ marginLeft: "auto", fontSize: 11 }}>
          {market.pair} · Hyperliquid
        </span>
      </div>
      <div className="chart-body">
        <div ref={el} style={{ position: "absolute", inset: 0 }} />
        {state !== "ready" && <div className="chart-overlay">{state === "loading" ? "Loading price history…" : state}</div>}
      </div>
    </div>
  );
}
