/** Chart colours read from the page theme. */
import { ColorType, CrosshairMode, LineStyle } from "lightweight-charts";

export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function themeOptions() {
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

export function seriesColors() {
  const up = cssVar("--up");
  const down = cssVar("--down");
  return { upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down };
}
