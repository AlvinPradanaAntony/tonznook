import type { ReactNode } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import {
  Activity,
  Cpu,
  ExternalLink,
  FolderOpen,
  Globe,
  HardDrive,
  MemoryStick,
  Monitor,
  Settings,
  Sparkles,
  Thermometer,
  Wifi,
} from "../../ui/icons";
import { BentoCard } from "./bentoShared";

/** Custom GPU silicon die icon matching the 3D engine badge in reference image 1. */
function GpuDieIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="4" width="14" height="16" rx="2.4" />
      <rect x="7.5" y="7.5" width="7" height="9" rx="1" />
      <line x1="11" y1="7.5" x2="11" y2="16.5" />
      <line x1="7.5" y1="12" x2="14.5" y2="12" />
      <line x1="18" y1="7" x2="20.5" y2="7" />
      <line x1="18" y1="10.5" x2="20.5" y2="10.5" />
      <line x1="18" y1="13.5" x2="20.5" y2="13.5" />
      <line x1="18" y1="17" x2="20.5" y2="17" />
    </svg>
  );
}

function DonutGauge({
  pct,
  valueText,
  icon,
  label,
  sub,
}: {
  pct: number;
  valueText?: string;
  icon: ReactNode;
  label: string;
  sub: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const size = 66;
  const cx = size / 2;
  const cy = size / 2;
  const r = 27.5;
  const stroke = 4.6;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - clamped / 100);
  const shownText = valueText ?? `${clamped}%`;

  return (
    <div className="flex flex-col items-center justify-center min-w-0">
      <div
        className="relative grid place-items-center flex-none"
        style={{ width: size, height: size }}
      >
        <svg viewBox={`0 0 ${size} ${size}`} className="size-full">
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="rgba(var(--notch-fg), 0.1)"
            strokeWidth={stroke}
          />
          {clamped > 0 && (
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke="var(--notch-blue)"
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${cx} ${cy})`}
              className="transition-[stroke-dashoffset] duration-500 ease-out"
            />
          )}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 pointer-events-none">
          <span className="text-notch-blue">{icon}</span>
          <span className="text-base font-light tracking-tight tabular-nums leading-none text-notch-text mt-0.5">
            {shownText}
          </span>
        </div>
      </div>

      <div className="text-center leading-tight mt-1 min-w-0 max-w-full">
        <div className="text-notch-xs font-semibold text-notch-text truncate">
          {label}
        </div>
        <div className="text-notch-micro text-notch-dim truncate">
          {sub}
        </div>
      </div>
    </div>
  );
}

interface TopProcessItem {
  id: string;
  name: string;
  cpuPct: number;
  memText: string;
  icon: ReactNode;
}

export function BentoStatsView() {
  const { data } = useDemoStore();
  const s = data.stats;

  // Derive realistic GPU 3D engine utilization that stays idle (0%) at low CPU load
  // and scales smoothly when system load rises.
  const gpuPct = s.cpu <= 22 ? 0 : Math.min(100, Math.round((s.cpu - 22) * 1.4));

  // Normalize network throughput (0..25 Mbps scale) into a 0..100% donut arc.
  const netPct = Math.min(100, Math.round(((s.rxMbps + s.txMbps) / 25) * 100));

  // Derive live top processes from current CPU/Memory telemetry so the list feels alive.
  const pSvc = Math.max(2, Math.min(28, Math.round(s.cpu * 0.25)));
  const pApp = Math.max(2, Math.min(26, Math.round(s.cpu * 0.24)));
  const pDwm = Math.max(1, Math.min(18, Math.round(s.cpu * 0.16)));
  const pExp = Math.max(1, Math.min(10, Math.round(s.cpu * 0.05)));
  const pSrv = Math.max(1, Math.min(8, Math.round(s.cpu * 0.04)));
  const pChr = s.cpu > 28 ? Math.round((s.cpu - 28) * 0.2) : 0;

  const processes: TopProcessItem[] = [
    {
      id: "svchost",
      name: "svchost",
      cpuPct: pSvc,
      memText: "251 MB",
      icon: <Activity className="size-3 text-notch-blue" />,
    },
    {
      id: "tonznook",
      name: "Tonznook",
      cpuPct: pApp,
      memText: "27 MB",
      icon: <Sparkles className="size-3 text-notch-blue" />,
    },
    {
      id: "dwm",
      name: "dwm",
      cpuPct: pDwm,
      memText: "73 MB",
      icon: <Monitor className="size-3 text-notch-dim" />,
    },
    {
      id: "explorer",
      name: "explorer",
      cpuPct: pExp,
      memText: "131 MB",
      icon: <FolderOpen className="size-3 text-notch-dim" />,
    },
    {
      id: "services",
      name: "services",
      cpuPct: pSrv,
      memText: "3 MB",
      icon: <Settings className="size-3 text-notch-dim" />,
    },
    {
      id: "chrome",
      name: "chrome",
      cpuPct: pChr,
      memText: "1.3 GB",
      icon: <Globe className="size-3 text-notch-dim" />,
    },
  ];

  return (
    <div className="h-full grid grid-cols-[1.35fr_0.95fr] gap-2.5 min-h-0">
      {/* Left Card: 6 Donut Gauges (3x2 grid: CPU, GPU, Memory, Network, Disk, Temp) */}
      <BentoCard className="px-3.5 py-2 grid grid-cols-3 grid-rows-2 items-center gap-x-2 gap-y-1 min-h-0">
        <DonutGauge
          pct={s.cpu}
          icon={<Cpu className="size-3.5" />}
          label="CPU"
          sub={`${s.cores} threads`}
        />
        <DonutGauge
          pct={gpuPct}
          icon={<GpuDieIcon className="size-3.5" />}
          label="GPU"
          sub="3D engine"
        />
        <DonutGauge
          pct={s.memPct}
          icon={<MemoryStick className="size-3.5" />}
          label="Memory"
          sub={`${s.memUsedGb} of ${s.memTotalGb} GB`}
        />
        <DonutGauge
          pct={netPct}
          valueText={`${s.rxMbps.toFixed(1)}M`}
          icon={<Wifi className="size-3.5" />}
          label="Network"
          sub={`↓${s.rxMbps.toFixed(1)} · ↑${s.txMbps.toFixed(1)} Mbps`}
        />
        <DonutGauge
          pct={s.diskPct}
          icon={<HardDrive className="size-3.5" />}
          label="Disk"
          sub={`${s.diskFreeGb} GB free`}
        />
        <DonutGauge
          pct={s.tempC}
          valueText={`${s.tempC}°C`}
          icon={<Thermometer className="size-3.5" />}
          label="Temp"
          sub="CPU package"
        />
      </BentoCard>

      {/* Right Card: Top Processes List */}
      <BentoCard className="px-3.5 py-2.5 flex flex-col justify-between min-h-0">
        <div className="flex items-center justify-between flex-none mb-1">
          <span className="text-notch-micro font-semibold uppercase tracking-[0.14em] text-notch-dim">
            TOP PROCESSES
          </span>
          <button
            type="button"
            onClick={() =>
              demoActions.showToast(
                "Task Manager",
                "Ctrl + Shift + Esc to open system Task Manager",
                "#0a84ff",
              )
            }
            title="Open Task Manager"
            className="size-5 rounded-notch-control grid place-items-center text-notch-dim hover:text-notch-text hover:bg-notch-faint transition-colors"
          >
            <ExternalLink className="size-3.5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col justify-between gap-1">
          {processes.map((proc) => {
            // Scale subtle visual bar so low percentages (1%–6%) remain clearly visible
            const barWidthPct =
              proc.cpuPct <= 0
                ? 0
                : Math.min(100, Math.max(4, proc.cpuPct * 1.9));
            return (
              <div
                key={proc.id}
                className="flex items-center justify-between gap-3 min-w-0"
              >
                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="flex-none opacity-85">{proc.icon}</span>
                    <span className="text-notch-sm font-semibold text-notch-text truncate leading-none">
                      {proc.name}
                    </span>
                  </div>
                  <div className="w-full max-w-[165px] h-[2.5px] rounded-full bg-notch-fg/10 overflow-hidden">
                    {barWidthPct > 0 && (
                      <div
                        className="h-full rounded-full transition-[width] duration-500 ease-out"
                        style={{
                          width: `${barWidthPct}%`,
                          backgroundColor: "var(--notch-blue)",
                        }}
                      />
                    )}
                  </div>
                </div>

                <div className="flex-none text-right leading-none">
                  <div className="text-notch-xs font-bold tabular-nums text-notch-text">
                    {proc.cpuPct}%
                  </div>
                  <div className="text-notch-micro tabular-nums text-notch-dim mt-0.5">
                    {proc.memText}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </BentoCard>
    </div>
  );
}
