import { useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { useSettings } from "../../settings/store";
import { Cpu, HardDrive, MemoryStick, Thermometer, Wifi } from "../../ui/icons";

function Sparkline({
  values,
  color,
  max = 100,
}: {
  values: number[];
  color: string;
  max?: number;
}) {
  if (values.length < 2) return null;
  const w = 160;
  const h = 48;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - (Math.max(0, Math.min(max, v)) / max) * (h - 6) - 3;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `0,${h} ${pts.join(" ")} ${w},${h}`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="absolute inset-x-0 bottom-0 w-full h-[54%] opacity-85 pointer-events-none"
    >
      <polygon points={area} fill={`${color}22`} />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts.join(" ")}
      />
    </svg>
  );
}

export default function StatsView(_props: ModuleViewProps) {
  const settings = useSettings();
  const { data } = useDemoStore();
  const s = data.stats;

  const cards = [
    {
      id: "cpu",
      label: "CPU",
      value: `${s.cpu}%`,
      sub: `${s.cores} cores`,
      icon: <Cpu className="size-3.5" />,
      color: "#0a84ff",
      history: s.cpuHistory,
      max: 100,
    },
    {
      id: "mem",
      label: "Memory",
      value: `${s.memPct}%`,
      sub: `${s.memUsedGb}/${s.memTotalGb} GB`,
      icon: <MemoryStick className="size-3.5" />,
      color: "#30d158",
      history: s.memHistory,
      max: 100,
    },
    {
      id: "net",
      label: "Network",
      value: `${s.rxMbps.toFixed(1)}`,
      sub: `↓ Mbps · ↑${s.txMbps.toFixed(1)}`,
      icon: <Wifi className="size-3.5" />,
      color: "#bf5af2",
      history: s.netHistory,
      max: 20,
    },
    {
      id: "disk",
      label: "Disk",
      value: `${s.diskPct}%`,
      sub: `${s.diskFreeGb} GB free`,
      icon: <HardDrive className="size-3.5" />,
      color: "#ff9f0a",
      history: s.diskHistory,
      max: 100,
    },
  ];

  if (settings.tempEnabled) {
    cards.push({
      id: "temp",
      label: "Temp",
      value: `${s.tempC}°C`,
      sub: "CPU package",
      icon: <Thermometer className="size-3.5" />,
      color: "#ff453a",
      history: s.tempHistory,
      max: 100,
    });
  }

  return (
    <div className="h-full flex gap-2.5 pt-2.5">
      {cards.map((c) => (
        <div
          key={c.id}
          className="relative flex-1 min-w-0 rounded-notch-card bg-notch-card px-3 py-2.5 overflow-hidden flex flex-col"
        >
          <Sparkline values={c.history} color={c.color} max={c.max} />
          <div className="text-notch-dim">{c.icon}</div>
          <div className="text-notch-xs font-semibold text-notch-dim mt-1">
            {c.label}
          </div>
          <div className="relative text-notch-kpi font-bold tracking-tight tabular-nums leading-tight">
            {c.value}
          </div>
          <div className="relative text-notch-caption text-notch-dim truncate">
            {c.sub}
          </div>
        </div>
      ))}
    </div>
  );
}
