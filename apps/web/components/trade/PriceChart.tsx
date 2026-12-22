"use client";
import { CandlestickSeries, ColorType, createChart, CrosshairMode, LineStyle, type IChartApi, type IPriceLine, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCandles, useTick, useVenueAccount } from "@/hooks/useVenue";
import { useWallet } from "@/hooks/useWallet";
import { chartCandles, type ChartCandle } from "@/lib/derive";
import { toDisplay } from "@/lib/format";
import { metaOf } from "@/lib/markets";
import { venue } from "@/lib/venue";

const TIMEFRAMES = [
  { id: "5m", sec: 300 },
  { id: "15m", sec: 900 },
  { id: "1h", sec: 3600 },
  { id: "4h", sec: 14_400 },
  { id: "1d", sec: 86_400 },
] as const;

type Tf = (typeof TIMEFRAMES)[number]["id"];

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function themeOptions() {
  return {
    layout: { background: { type: ColorType.Solid, color: cssVar("--panel") }, textColor: cssVar("--text-3"), fontSize: 11, fontFamily: "Inter, ui-sans-serif, system-ui" },
    grid: { vertLines: { color: cssVar("--chart-grid") }, horzLines: { color: cssVar("--chart-grid") } },
    rightPriceScale: { borderColor: cssVar("--border") },
    timeScale: { borderColor: cssVar("--border"), timeVisible: true, secondsVisible: false },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: cssVar("--text-3"), labelBackgroundColor: cssVar("--raised"), style: LineStyle.Dashed },
      horzLine: { color: cssVar("--text-3"), labelBackgroundColor: cssVar("--raised"), style: LineStyle.Dashed },
    },
  };
}

function seriesColors() {
  const up = cssVar("--up");
  const down = cssVar("--down");
  return { upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down };
}

export function PriceChart({ market }: { market: string }) {
  const [tf, setTf] = useState<Tf>("15m");
  const sec = TIMEFRAMES.find((t) => t.id === tf)!.sec;
  const meta = metaOf(market);
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const last = useRef<ChartCandle | null>(null);
  const lines = useRef<IPriceLine[]>([]);
  const [hover, setHover] = useState<ChartCandle | null>(null);

  const q = useCandles(market, tf, 300);
  const tick = useTick(market);
  const w = useWallet();
  const account = useVenueAccount(w.address);
  const data = useMemo(() => (q.data ? chartCandles(market, q.data) : []), [q.data, market]);

  // create once per market
  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, { autoSize: true, ...themeOptions(), handleScroll: { vertTouchDrag: false }, localization: { priceFormatter: (p: number) => p.toFixed(meta.dp) } });
    const s = c.addSeries(CandlestickSeries, { ...seriesColors(), priceFormat: { type: "price", precision: meta.dp, minMove: 10 ** -meta.dp }, priceLineStyle: LineStyle.Dotted });
    chart.current = c;
    series.current = s;
    c.subscribeCrosshairMove((p) => {
      const d = p.seriesData.get(s) as ChartCandle | undefined;
      setHover(d && p.time ? { ...d, time: Number(p.time) } : null);
    });
    const onTheme = () => {
      c.applyOptions(themeOptions());
      s.applyOptions(seriesColors());
    };
    window.addEventListener("orbitfx-theme", onTheme);
    return () => {
      window.removeEventListener("orbitfx-theme", onTheme);
      c.remove();
      chart.current = null;
      series.current = null;
      lines.current = [];
    };
  }, [market, meta.dp]);

  // history
  useEffect(() => {
    if (!series.current) return;
    series.current.setData(data.map((d) => ({ ...d, time: d.time as UTCTimestamp })));
    last.current = data.at(-1) ?? null;
    if (data.length && data.length < 90) chart.current?.timeScale().fitContent();
    else if (data.length) chart.current?.timeScale().scrollToRealTime();
  }, [data]);

  // live round: update the current bar only
  useEffect(() => {
    if (!tick || !series.current || !last.current) return;
    const price = toDisplay(market, tick.price);
    const t = Math.floor(tick.ts / sec) * sec;
    const prev = last.current;
    if (t < prev.time) return;
    const bar: ChartCandle =
      t === prev.time
        ? { ...prev, high: Math.max(prev.high, price), low: Math.min(prev.low, price), close: price }
        : { time: t, open: prev.close, high: Math.max(prev.close, price), low: Math.min(prev.close, price), close: price };
    series.current.update({ ...bar, time: bar.time as UTCTimestamp });
    last.current = bar;
  }, [tick, market, sec]);

  // overlays for the trader's own positions
  useEffect(() => {
    const s = series.current;
    if (!s) return;
    lines.current.forEach((l) => s.removePriceLine(l));
    lines.current = [];
    const mine = account.data?.positions.filter((p) => p.market === market) ?? [];
    const text = cssVar("--text-2");
    const down = cssVar("--down");
    for (const p of mine) {
      const add = (usd: number | null, title: string, color: string, style = LineStyle.Dashed) => {
        const price = toDisplay(market, usd);
        if (Number.isFinite(price)) lines.current.push(s.createPriceLine({ price, color, lineWidth: 1, lineStyle: style, axisLabelVisible: true, title }));
      };
      add(p.entryPrice, `${p.isLong ? "Long" : "Short"} entry`, text, LineStyle.Solid);
      add(p.liqPrice, "Liq.", down);
      add(p.tp, "TP", text, LineStyle.Dotted);
      add(p.sl, "SL", text, LineStyle.Dotted);
    }
  }, [account.data, market, data]);

  const shown = hover ?? last.current;
  const chg = shown ? shown.close / shown.open - 1 : NaN;
  return (
    <div className="panel chart-panel">
      <div className="panel-head" style={{ gap: 12 }}>
        <div className="chips" style={{ flexWrap: "nowrap" }} role="group" aria-label="Timeframe">
          {TIMEFRAMES.map((t) => (
            <button key={t.id} className="chip" aria-pressed={t.id === tf} onClick={() => setTf(t.id)}>
              {t.id}
            </button>
          ))}
        </div>
        {shown && (
          <div className="row num hide-sm" style={{ gap: 10, fontSize: 11 }}>
            <span className="faint">O</span>
            <span>{shown.open.toFixed(meta.dp)}</span>
            <span className="faint">H</span>
            <span>{shown.high.toFixed(meta.dp)}</span>
            <span className="faint">L</span>
            <span>{shown.low.toFixed(meta.dp)}</span>
            <span className="faint">C</span>
            <span className={chg >= 0 ? "up" : "down"}>{shown.close.toFixed(meta.dp)}</span>
          </div>
        )}
        <span className="faint hide-sm" style={{ marginLeft: "auto", fontSize: 11 }} title="Candles built from the venue's price feed">
          {meta.pair} · {venue.name}
        </span>
      </div>
      <div className="chart-body">
        <div ref={el} style={{ position: "absolute", inset: 0 }} />
        {q.loading && <div className="chart-overlay">Loading price history…</div>}
        {!q.loading && q.data && data.length === 0 && <div className="chart-overlay">No price history for this market yet.</div>}
        {q.error && !q.data && <div className="chart-overlay down">Couldn&apos;t load candles: {q.error.message}</div>}
      </div>
    </div>
  );
}
