/** Chart colours read from the page's design tokens. */
import { ColorType, CrosshairMode, LineStyle, TickMarkType, type Time } from "lightweight-charts";

export const cssVar = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** The library writes times in UTC. The rest of the page uses the clock of the reader. */
const local = (t: Time, o: Intl.DateTimeFormatOptions) => new Date(Number(t) * 1000).toLocaleString("en-GB", o);
const TICK: Record<TickMarkType, Intl.DateTimeFormatOptions> = {
  [TickMarkType.Year]: { year: "numeric" },
  [TickMarkType.Month]: { month: "short" },
  [TickMarkType.DayOfMonth]: { day: "numeric", month: "short" },
  [TickMarkType.Time]: { hour: "2-digit", minute: "2-digit" },
  [TickMarkType.TimeWithSeconds]: { hour: "2-digit", minute: "2-digit", second: "2-digit" },
};

export function themeOptions() {
  const line = { color: cssVar("--text-3"), labelBackgroundColor: cssVar("--raised"), style: LineStyle.Dashed };
  return {
    layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: cssVar("--text-2"), fontSize: 11, fontFamily: getComputedStyle(document.body).fontFamily },
    grid: { vertLines: { color: cssVar("--chart-grid") }, horzLines: { color: cssVar("--chart-grid") } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderColor: cssVar("--line"), timeVisible: true, secondsVisible: false, tickMarkFormatter: (t: Time, type: TickMarkType) => local(t, TICK[type]) },
    localization: { timeFormatter: (t: Time) => local(t, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) },
    crosshair: { mode: CrosshairMode.Normal, vertLine: line, horzLine: line },
  };
}

export function seriesColors() {
  const up = cssVar("--up");
  const down = cssVar("--down");
  return { upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down };
}
