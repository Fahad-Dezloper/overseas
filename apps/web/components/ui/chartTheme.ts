/** Chart colours read from the page's design tokens. */
import { ColorType, CrosshairMode, LineStyle } from "lightweight-charts";

export const cssVar = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function themeOptions() {
  const line = { color: cssVar("--text-3"), labelBackgroundColor: cssVar("--raised"), style: LineStyle.Dashed };
  return {
    layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: cssVar("--text-2"), fontSize: 11, fontFamily: getComputedStyle(document.body).fontFamily },
    grid: { vertLines: { color: cssVar("--chart-grid") }, horzLines: { color: cssVar("--chart-grid") } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderColor: cssVar("--line"), timeVisible: true, secondsVisible: false },
    crosshair: { mode: CrosshairMode.Normal, vertLine: line, horzLine: line },
  };
}

export function seriesColors() {
  const up = cssVar("--up");
  const down = cssVar("--down");
  return { upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down };
}
