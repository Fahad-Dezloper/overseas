/** Small price line. Decorative: the numbers next to it carry the information. */
export function Sparkline({ data, up, width = 96, height = 32 }: { data: number[]; up: boolean; width?: number; height?: number }) {
  if (data.length < 2) return <span className="spark-empty" style={{ width, height }} />;
  const min = Math.min(...data);
  const span = Math.max(...data) - min || 1;
  const pts = data.map((v, i) => `${((i / (data.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`);
  return (
    <svg className={up ? "up" : "down"} width={width} height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden>
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
