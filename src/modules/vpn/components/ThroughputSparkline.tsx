interface ThroughputSparklineProps {
  rxHistory: number[];
  txHistory: number[];
}

export function ThroughputSparkline({
  rxHistory,
  txHistory,
}: ThroughputSparklineProps) {
  const maxVal = Math.max(1024, ...rxHistory, ...txHistory);
  const w = 220;
  const h = 38;
  const toPoints = (arr: number[]) => {
    if (arr.length <= 1) return `0,${h} ${w},${h}`;
    return arr
      .map((v, i) => {
        const x = (i / (arr.length - 1)) * w;
        const y = h - Math.max(1, (v / maxVal) * (h - 4));
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  };

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-[220px] h-[38px] overflow-visible shrink-0"
      aria-label="VPN throughput sparkline"
    >
      <line
        x1="0"
        y1={h - 1}
        x2={w}
        y2={h - 1}
        stroke="var(--rule)"
        strokeWidth="1"
      />
      <polyline
        fill="none"
        stroke="var(--ink-faint)"
        strokeWidth="1.2"
        strokeDasharray="2 2"
        points={toPoints(txHistory)}
      />
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.5"
        points={toPoints(rxHistory)}
      />
    </svg>
  );
}
