"use client";
import { CandlestickSeries, createChart, HistogramSeries, LineSeries, LineStyle, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { useBars } from "@/hooks/useLive";
import type { Asset } from "@/lib/assets";
import { fmtNum, fmtPct, fmtUsdCompact } from "@/lib/format";
import type { Timeframe } from "@/lib/horizon";
import { movingAverage, trimWicks, type Candle } from "@/lib/trade/book";
import { cssVar, seriesColors, themeOptions } from "../ui/chartTheme";
import { Empty } from "../ui/Feedback";

/** Bars in view when a timeframe opens. The rest is reached by dragging. */
const VISIBLE = 100;
const AVERAGES = [
  { bars: 7, color: "--cta" },
  { bars: 25, color: "--link" },
] as const;

/** Price range that holds 96% of the closes and the last price, with room for ordinary wicks. */
function focusRange(rows: Candle[]) {
  if (!rows.length) return null;
  const closes = rows.map((r) => r.close).sort((a, b) => a - b);
  const at = (q: number) => closes[Math.round((closes.length - 1) * q)]!;
  const last = rows.at(-1)!.close;
  const [lo, hi] = [Math.min(at(0.02), last), Math.max(at(0.98), last)];
  const room = (hi - lo) * 0.25 || hi * 0.0005;
  return { priceRange: { minValue: lo - room, maxValue: hi + room } };
}

interface Drawn {
  api: IChartApi;
  bars: ISeriesApi<"Candlestick">;
  line: ISeriesApi<"Line">;
  volume: ISeriesApi<"Histogram">;
  averages: ISeriesApi<"Line">[];
}

const time = (c: { time: number }) => c.time as UTCTimestamp;

export function SpotChart({ asset, tf, line, averages }: { asset: Asset; tf: Timeframe; line: boolean; averages: boolean }) {
  const q = useBars(asset, tf);
  const { bars } = q;
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<Drawn | null>(null);
  const data = useRef<Candle[]>([]);
  /** What is on the chart now, to tell a new price from new history. */
  const drawn = useRef<{ tf: string; rows?: Candle[]; count: number; last: number }>({ tf: "", count: 0, last: 0 });
  /** Time of the bar under the pointer. */
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    if (!el.current) return;
    // Vertical drags scroll the page on phones instead of the price scale.
    const api = createChart(el.current, { autoSize: true, ...themeOptions(), handleScroll: { vertTouchDrag: false } });
    const autoscaleInfoProvider = () => {
      // A single trade of a fraction of a cent can print a far-off price. Scale to where most bars
      // close, so one such wick does not flatten the chart.
      const range = api.timeScale().getVisibleLogicalRange();
      const all = data.current;
      return focusRange(range ? all.slice(Math.max(0, Math.floor(range.from)), Math.ceil(range.to) + 1) : all);
    };
    const priceFormat = { type: "price" as const, precision: asset.dp, minMove: 10 ** -asset.dp };
    const quiet = { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false };
    const candles = api.addSeries(CandlestickSeries, { ...seriesColors(), priceFormat, priceLineStyle: LineStyle.Dotted, autoscaleInfoProvider });
    const closes = api.addSeries(LineSeries, { color: cssVar("--text"), lineWidth: 2, priceFormat, priceLineStyle: LineStyle.Dotted, autoscaleInfoProvider });
    const means = AVERAGES.map((a) => api.addSeries(LineSeries, { color: cssVar(a.color), lineWidth: 1, priceFormat, ...quiet, autoscaleInfoProvider: () => null }));
    const volume = api.addSeries(HistogramSeries, { priceScaleId: "volume", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    candles.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: 0.24 } });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    api.subscribeCrosshairMove((e) => setHover(e.point && typeof e.time === "number" ? e.time : null));
    chart.current = { api, bars: candles, line: closes, volume, averages: means };
    return () => {
      api.remove();
      chart.current = null;
      drawn.current = { tf: "", count: 0, last: 0 };
    };
  }, [asset.dp]);

  useEffect(() => {
    chart.current?.bars.applyOptions({ visible: !line });
    chart.current?.line.applyOptions({ visible: line });
  }, [line, asset.dp]);

  useEffect(() => {
    chart.current?.averages.forEach((s) => s.applyOptions({ visible: averages }));
  }, [averages, asset.dp]);

  const history = q.data?.rows;
  useEffect(() => {
    const c = chart.current;
    if (!c || !bars) return;
    const [up, down] = [cssVar("--up-soft"), cssVar("--down-soft")];
    const candle = (r: Candle) => ({ time: time(r), open: r.open, high: r.high, low: r.low, close: r.close });
    const volume = (r: Candle) => ({ time: time(r), value: r.volume, color: r.close >= r.open ? up : down });
    const was = drawn.current;
    data.current = bars;
    const shown = trimWicks(bars);
    const means = AVERAGES.map((a) => movingAverage(bars, a.bars));
    const last = shown.at(-1);
    const next = last && (last.time === was.last || last.time === was.last + tf.sec);
    if (was.tf === tf.id && was.rows === history && next) {
      // Between two answers only the newest bar moves, or a new one starts.
      c.bars.update(candle(last));
      c.line.update({ time: time(last), value: last.close });
      c.volume.update(volume(last));
      means.forEach((m, i) => m.length && c.averages[i]!.update({ time: time(m.at(-1)!), value: m.at(-1)!.value }));
      drawn.current = { ...was, last: last.time, count: was.count + (last.time === was.last ? 0 : 1) };
      return;
    }
    const view = c.api.timeScale().getVisibleLogicalRange();
    c.bars.setData(shown.map(candle));
    c.line.setData(shown.map((r) => ({ time: time(r), value: r.close })));
    c.volume.setData(shown.map(volume));
    means.forEach((m, i) => c.averages[i]!.setData(m.map((v) => ({ time: time(v), value: v.value }))));
    // A timeframe opens at its newest bars. After that the view stays where the user put it.
    const moved = bars.length - was.count;
    c.api.timeScale().setVisibleLogicalRange(was.tf === tf.id && view ? { from: view.from + moved, to: view.to + moved } : { from: bars.length - VISIBLE, to: bars.length + 6 });
    drawn.current = { tf: tf.id, rows: history, count: bars.length, last: last?.time ?? 0 };
  }, [bars, history, tf]);

  const now = (hover !== null && bars?.find((b) => b.time === hover)) || bars?.at(-1);
  const change = now ? now.close - now.open : 0;
  return (
    <div className="chart-body">
      <div ref={el} className="chart-canvas" />
      {now && (
        <div className="chart-legend num">
          {(["open", "high", "low", "close"] as const).map((k) => (
            <span key={k}>
              {k[0]!.toUpperCase()} <b className={change < 0 ? "down" : "up"}>{fmtNum(now[k], asset.dp)}</b>
            </span>
          ))}
          <b className={change < 0 ? "down" : "up"}>{fmtPct((change / now.open) * 100, 2, true)}</b>
          <span>
            Vol <b>{fmtUsdCompact(now.volume)}</b>
          </span>
          {averages &&
            AVERAGES.map((a) => (
              <span key={a.bars} style={{ color: `var(${a.color})` }}>
                MA{a.bars}
              </span>
            ))}
        </div>
      )}
      {q.loading && (
        <div className="chart-over">
          <span className="spinner lg" role="status" aria-label="Loading prices" />
        </div>
      )}
      {q.error && !bars && (
        <div className="chart-over solid">
          <Empty title="The chart could not be loaded" error onRetry={() => void q.refetch()}>
            {q.error.message}
          </Empty>
        </div>
      )}
      {bars && bars.length === 0 && (
        <div className="chart-over solid">
          <Empty title="No trades yet" />
        </div>
      )}
    </div>
  );
}
