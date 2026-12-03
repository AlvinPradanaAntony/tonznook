import { useState, type CSSProperties } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import { Activity, ArrowDown, ArrowUp, Play, Square } from "../../ui/icons";
import { PillButton } from "../../ui/primitives";

type SpeedDirection = "down" | "up";

const SPEED_ACCENT: Record<SpeedDirection, string> = {
  down: "var(--discovery-accent, var(--notch-blue))",
  up: "#48c7ab",
};

const DIAL_X = 140;
const DIAL_Y = 99;
const DIAL_RADIUS = 78;
const DIAL_SWEEP = 240;

function dialPoint(angle: number, radius: number): [number, number] {
  const radians = angle * Math.PI / 180;
  return [DIAL_X + radius * Math.sin(radians), DIAL_Y - radius * Math.cos(radians)];
}

const dialArc = `M ${dialPoint(-DIAL_SWEEP / 2, DIAL_RADIUS).join(" ")} A ${DIAL_RADIUS} ${DIAL_RADIUS} 0 1 1 ${dialPoint(DIAL_SWEEP / 2, DIAL_RADIUS).join(" ")}`;

function Speedometer({
  rate,
  max,
  direction,
}: {
  rate: number | null;
  max: number;
  direction: SpeedDirection;
}) {
  const fraction = Math.min(1, Math.max(0, (rate ?? 0) / max));
  const needleAngle = DIAL_SWEEP * (fraction - 0.5);
  const label = direction === "down" ? "Download" : "Upload";

  const accent = SPEED_ACCENT[direction];

  return (
    <div
      className="relative grid min-h-0 place-items-center overflow-hidden rounded-notch-panel border border-notch-fg/10"
      style={
        {
          "--speed-accent": accent,
          background:
            "radial-gradient(ellipse at 50% 46%, color-mix(in srgb, var(--speed-accent) 12%, transparent), transparent 74%)",
        } as CSSProperties
      }
    >
      <svg
        className="absolute top-0.5 h-[calc(100%-4px)] w-full overflow-visible"
        viewBox="0 0 280 160"
        aria-hidden="true"
        focusable="false"
      >
        <path
          className="fill-none stroke-notch-fg/15 stroke-5 [stroke-linecap:round]"
          d={dialArc}
        />
        <path
          className="fill-none stroke-(--speed-accent) stroke-5 transition-[stroke-dashoffset,stroke] duration-235 ease-out [stroke-linecap:round] motion-reduce:transition-none"
          d={dialArc}
          pathLength={100}
          strokeDasharray="100 100"
          strokeDashoffset={100 * (1 - fraction)}
        />
        {Array.from({ length: 21 }, (_, index) => {
          const angle = DIAL_SWEEP * (index / 20 - 0.5);
          const major = index % 5 === 0;
          const [x1, y1] = dialPoint(angle, 71);
          const [x2, y2] = dialPoint(angle, major ? 63 : 67);
          const [x, y] = dialPoint(angle, 94);
          return (
            <g key={index}>
              <line
                className={major ? "stroke-notch-dim stroke-1" : "stroke-notch-fg/25 stroke-1"}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
              />
              {major && (
                <text className="fill-notch-dim text-notch-2xs" x={x} y={y} dy="0.35em" textAnchor="middle">
                  {max * index / 20}
                </text>
              )}
            </g>
          );
        })}
        <g transform={`translate(${DIAL_X} ${DIAL_Y})`}>
          <g
            className="fill-(--speed-accent) transition-[transform,fill] duration-235 ease-out motion-reduce:transition-none"
            style={{ transform: `rotate(${needleAngle}deg)` }}
          >
            <path d="M -2 5 L 0 -58 L 2 5 Z" />
          </g>
          <circle className="fill-notch-bg stroke-(--speed-accent) stroke-[1.5]" r={5} />
        </g>
      </svg>
      <div className="absolute top-[69%] flex items-baseline gap-1.5 tabular-nums">
        <output
          className="text-[27px] leading-none font-bold tracking-[-0.035em]"
          aria-label={label + " speed in Mbps"}
          aria-live="off"
        >
          {rate === null ? "—" : rate.toFixed(1)}
        </output>
        <span className="text-notch-2xs text-notch-dim">Mbps</span>
      </div>
    </div>
  );
}

export function BentoSpeedTest() {
  const { data, speedtestRun: run } = useDemoStore();
  const [selection, setSelection] = useState<SpeedDirection>("down");
  const { ping, down, up, colo } = data.speedtest;
  const direction = run ? run.phase === "up" ? "up" : "down" : selection;
  const rate = run ? run.phase === "ping" ? null : run.mbps : direction === "down" ? down : up;
  const max = Math.max(200, Math.ceil(Math.max(down, up, run?.mbps ?? 0) / 100) * 100);
  const status = run
    ? run.phase === "ping" ? "Measuring latency…" : run.phase === "down" ? "Testing download…" : "Testing upload…"
    : "Last completed test";
  const metrics = [
    { key: "down" as const, label: "Download", Icon: ArrowDown, value: run ? run.download ?? (run.phase === "down" ? run.mbps : null) : down },
    { key: "up" as const, label: "Upload", Icon: ArrowUp, value: run ? run.phase === "up" ? run.mbps : null : up },
  ];

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-3">
      <Speedometer rate={rate} max={max} direction={direction} />
      <div className="flex min-w-0 flex-col justify-between gap-1.5">
        <div className="grid gap-1">
          <div className="grid min-h-8 grid-cols-[15px_minmax(0,1fr)_auto] items-center gap-2 rounded-notch-input border border-transparent bg-notch-fg/5 px-2.5 text-left text-notch-xs text-notch-dim">
            <Activity size={15} className="text-notch-dim" aria-hidden="true" />
            <span>Latency</span>
            <strong className="text-base text-notch-text tabular-nums">
              {(run ? run.ping : ping) ?? "—"} <span className="text-notch-2xs font-medium text-notch-dim">ms</span>
            </strong>
          </div>
          {metrics.map(({ key, label, Icon, value }) => {
            const pressed = direction === key && run?.phase !== "ping";
            const accent = SPEED_ACCENT[key];
            return (
              <button
                key={key}
                type="button"
                className="notch-focus-ring grid min-h-8 cursor-pointer grid-cols-[15px_minmax(0,1fr)_auto] items-center gap-2 rounded-notch-input border border-transparent bg-notch-fg/5 px-2.5 text-left text-notch-xs text-notch-dim transition-colors hover:bg-notch-fg/10 disabled:cursor-default disabled:opacity-60"
                style={
                  {
                    "--speed-accent": accent,
                    ...(pressed
                      ? {
                          borderColor: "color-mix(in srgb, var(--speed-accent) 34%, transparent)",
                          background: "color-mix(in srgb, var(--speed-accent) 9%, transparent)",
                        }
                      : undefined),
                  } as CSSProperties
                }
                aria-pressed={pressed}
                disabled={run !== null}
                onClick={() => setSelection(key)}
              >
                <Icon size={15} className="text-(--speed-accent)" aria-hidden="true" />
                <span>{label}</span>
                <strong className="text-base text-notch-text tabular-nums">
                  {value?.toFixed(1) ?? "—"} <span className="text-notch-2xs font-medium text-notch-dim">Mbps</span>
                </strong>
              </button>
            );
          })}
        </div>
        <footer className="flex items-center justify-between gap-2">
          <div>
            <span className="block text-notch-xs font-semibold" role="status">{status}</span>
            <span className="block text-notch-2xs text-notch-dim">Demo test · {colo}</span>
          </div>
          <PillButton
            variant={run ? "default" : "primary"}
            onClick={run ? demoActions.cancelSpeedtest : demoActions.startSpeedtest}
          >
            {run ? <Square size={12} aria-hidden="true" /> : <Play size={12} aria-hidden="true" />}
            {run ? "Cancel" : "Run Speed Test"}
          </PillButton>
        </footer>
      </div>
    </div>
  );
}
