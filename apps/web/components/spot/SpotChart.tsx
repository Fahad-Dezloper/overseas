"use client";
import { CandlestickSeries, createChart, HistogramSeries, LineStyle, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { useCandles } from "@/hooks/useMarkets";
import type { Asset } from "@/lib/assets";
import { TIMEFRAMES, type Timeframe } from "@/lib/horizon";
import { trimWicks, type Candle } from "@/lib/trade/book";
import { cssVar, seriesColors, themeOptions } from "../ui/chartTheme";
import { Empty } from "../ui/Feedback";

const SOURCE = { binance: "Binance PAXG/USDC, live", pool: "Pool on Base, from GeckoTerminal", stellar: "Trades on Stellar mainnet" };

/** Bars in view when a timeframe opens. The rest is reached by dragging. */
const VISIBLE = 90;

/** Price range that holds 96% of the closes and the last price, with room for ordinary wicks. */
function focusRange(rows: Candle[]) {
  if (!rows.length) return null;
  const closes = rows.map((r) => r.close).sort((a, b) => a - b);
  const at = (q: number) => closes[Math.round((closes.length - 1) * q)]!;
  const last = rows.at(-1)!.close;
  const [lo, hi] = [Math.min(at(0.02), last), Math.max(at(0.98), last)];
  const room = (hi - lo) * 0.25 || hi * 0.002;
  return { priceRange: { minValue: lo - room, maxValue: hi + room } };
}

export function SpotChart({ asset }: { asset: Asset }) {
  const [tf, setTf] = useState<Timeframe>(TIMEFRAMES[2]);
  const q = useCandles(asset, tf);
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<{ api: IChartApi; bars: ISeriesApi<"Candlestick">; volume: ISeriesApi<"Histogram"> } | null>(null);
  const shown = useRef("");
  const data = useRef<Candle[]>([]);
  const rows = q.data?.rows;

  useEffect(() => {
    if (!el.current) return;
    // Vertical drags scroll the page on phones instead of the price scale.
    const api = createChart(el.current, { autoSize: true, ...themeOptions(), handleScroll: { vertTouchDrag: false } });
    const bars = api.addSeries(CandlestickSeries, { ...seriesColors(), priceFormat: { type: "price", precision: asset.dp, minMove: 10 ** -asset.dp }, priceLineStyle: LineStyle.Dotted });
    // A single trade of a fraction of a cent can print a far-off price. Scale to where most bars
    // close, so one such wick does not flatten the chart.
    bars.applyOptions({
      autoscaleInfoProvider: () => {
        const range = api.timeScale().getVisibleLogicalRange();
        const all = data.current;
        const seen = range ? all.slice(Math.max(0, Math.floor(range.from)), Math.ceil(range.to) + 1) : all;
        return focusRange(seen);
      },
    });
    const volume = api.addSeries(HistogramSeries, { priceScaleId: "volume", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    bars.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.24 } });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    chart.current = { api, bars, volume };
    return () => {
      api.remove();
      chart.current = null;
      shown.current = "";
    };
  }, [asset.dp]);

  useEffect(() => {
    const c = chart.current;
    if (!c || !rows) return;
    const [up, down] = [cssVar("--up-soft"), cssVar("--down-soft")];
    data.current = rows;
    c.bars.setData(trimWicks(rows).map((r: Candle) => ({ time: r.time as UTCTimestamp, open: r.open, high: r.high, low: r.low, close: r.close })));
    c.volume.setData(rows.map((r) => ({ time: r.time as UTCTimestamp, value: r.volume, color: r.close >= r.open ? up : down })));
    // Position the view once per timeframe, then leave it where the user put it.
    if (shown.current !== tf.id) {
      shown.current = tf.id;
      c.api.timeScale().setVisibleLogicalRange({ from: rows.length - Math.min(VISIBLE, Math.max(rows.length, 20)), to: rows.length + 4 });
    }
  }, [rows, tf]);

  return (
    <section className="panel chart-panel" aria-label={`${asset.code} price chart`}>
      <div className="panel-head">
        <div className="tabs pills small" role="group" aria-label="Bar length">
          {TIMEFRAMES.map((t) => (
            <button key={t.id} aria-pressed={t.id === tf.id} onClick={() => setTf(t)}>
              {t.id}
            </button>
          ))}
        </div>
        <span className="help push">{asset.test && "Real price: "}
          {q.data && SOURCE[q.data.source]}</span>
      </div>
      <div className="chart-body">
        <div ref={el} className="chart-canvas" />
        {q.loading && (
          <div className="chart-over">
            <span className="spinner lg" role="status" aria-label="Loading prices" />
          </div>
        )}
        {q.error && !rows && (
          <div className="chart-over solid">
            <Empty title="The chart could not be loaded" error onRetry={() => void q.refetch()}>
              {q.error.message}
            </Empty>
          </div>
        )}
        {rows && rows.length === 0 && (
          <div className="chart-over solid">
            <Empty title="No trades yet">Nobody has traded this asset here.</Empty>
          </div>
        )}
      </div>
    </section>
  );
}
