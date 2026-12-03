import { useId, type CSSProperties, type ReactNode } from "react";
import { BentoCard } from "./bentoShared";

const METRIC_ACCENT: Record<"cpu" | "memory" | "download", string> = {
  cpu: "color-mix(in srgb, var(--notch-blue) 74%, var(--notch-text))",
  memory: "color-mix(in srgb, var(--notch-purple) 70%, var(--notch-text))",
  download: "color-mix(in srgb, #42baaa 85%, var(--notch-text))",
};

const WIDTH = 100;
const TOP = 4;
const BASE = 36;
const SIDE = 4;

export function BentoOverviewMetric({
  kind,
  label,
  icon,
  value,
  history,
  max = 100,
  onOpenStats,
}: {
  kind: "cpu" | "memory" | "download";
  label: string;
  icon: ReactNode;
  value: number;
  history: number[];
  max?: number;
  onOpenStats: () => void;
}) {
  const fillId = useId();
  const isDownload = kind === "download";
  const samples = history.length ? history : [value];
  const step = (WIDTH - SIDE * 2) / samples.length;
  const y = (sample: number) => BASE - Math.min(max, Math.max(0, sample)) / max * (BASE - TOP);
  const points = samples.map((sample, index) => ({
    x: samples.length === 1 ? WIDTH - SIDE : SIDE + index * (WIDTH - SIDE * 2) / (samples.length - 1),
    y: y(sample),
  }));
  const first = points[0];
  const latest = points[points.length - 1];
  const line = points.map(({ x, y }) => `${x},${y}`).join(" ");
  const displayValue = isDownload ? value.toFixed(1) : String(value);
  const unit = isDownload ? "Mbps" : "%";

  return (
    <BentoCard>
      <button
        type="button"
        className="grid size-full min-w-0 cursor-pointer grid-rows-[14px_20px_minmax(0,1fr)] gap-1 rounded-[inherit] px-2.5 pt-2.5 pb-1.5 text-left transition-colors hover:bg-notch-fg/5 focus-visible:bg-notch-fg/5 focus-visible:outline-2 focus-visible:-outline-offset-3 focus-visible:outline-(--metric-color)"
        style={{ "--metric-color": METRIC_ACCENT[kind] } as CSSProperties}
        onClick={onOpenStats}
        aria-label={`${label} ${displayValue}${isDownload ? " " : ""}${unit}. Open Stats`}
      >
        <span className="flex min-w-0 items-center gap-1 whitespace-nowrap text-notch-micro font-semibold text-notch-dim">
          <span className="text-(--metric-color)" aria-hidden="true">{icon}</span>
          {label}
        </span>
        <span className="flex min-w-0 items-baseline gap-0.5 whitespace-nowrap text-[19px] leading-none font-[680] tracking-[-0.04em] tabular-nums">
          {displayValue}<span className="text-notch-micro font-semibold tracking-normal text-notch-dim">{unit}</span>
        </span>
        <svg
          className="size-full min-h-0 text-(--metric-color)"
          viewBox={`0 0 ${WIDTH} 40`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line
            className="stroke-notch-fg/10"
            strokeDasharray="2 3"
            vectorEffect="non-scaling-stroke"
            x1={SIDE}
            x2={WIDTH - SIDE}
            y1={20}
            y2={20}
          />
          <line
            className="stroke-notch-fg/10"
            vectorEffect="non-scaling-stroke"
            x1={SIDE}
            x2={WIDTH - SIDE}
            y1={BASE}
            y2={BASE}
          />
          {isDownload ? (
            samples.map((sample, index) => (
              <rect
                key={index}
                x={SIDE + index * step + step * 0.16}
                y={y(sample)}
                width={step * 0.68}
                height={BASE - y(sample)}
                rx={1.4}
                fill="currentColor"
                opacity={index === samples.length - 1 ? 1 : 0.43}
              />
            ))
          ) : (
            <>
              <defs>
                <linearGradient id={fillId} x2="0%" y2="100%">
                  <stop offset="0%" stopColor="currentColor" stopOpacity={0.26} />
                  <stop offset="100%" stopColor="currentColor" stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <polygon points={`${first.x},${BASE} ${line} ${latest.x},${BASE}`} fill={`url(#${fillId})`} />
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                points={line}
              />
              <circle fill="currentColor" cx={latest.x} cy={latest.y} r={2.2} />
            </>
          )}
        </svg>
      </button>
    </BentoCard>
  );
}
