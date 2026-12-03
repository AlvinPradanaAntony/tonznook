import { useId, useState, type CSSProperties } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { BentoNetworkSubView } from "../../shell/useNotchState";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Wifi,
  WifiOff,
} from "../../ui/icons";
import { BentoCard } from "./bentoShared";
import { BentoNetworkDiscovery } from "./BentoNetworkDiscovery";

export function BentoNetworkView({
  subView,
  onChangeSubView,
}: {
  subView: BentoNetworkSubView;
  onChangeSubView: (view: BentoNetworkSubView) => void;
}) {
  if (subView !== "monitor") {
    return <BentoNetworkDiscovery view={subView} onChangeView={onChangeSubView} />;
  }
  return (
    <BentoNetworkMonitor onOpenNetworks={() => onChangeSubView("radar")} />
  );
}

function BentoNetworkMonitor({
  onOpenNetworks,
}: {
  onOpenNetworks: () => void;
}) {
  const { data } = useDemoStore();
  const [revealedSsid, setRevealedSsid] = useState<string | null>(null);
  const connected = data.radios.wifi
    ? data.wifiNetworks.find((network) => network.connected)
    : undefined;
  const online = Boolean(connected);
  const ssid = connected?.ssid ?? "";
  const quality = connected?.quality ?? 0;
  const revealPublicIp = online && revealedSsid === ssid;
  const ConnectionIcon = online ? Wifi : WifiOff;
  const { stats } = data;
  const publicIp = "103.147.45.197";

  const copyPublicIp = async () => {
    try {
      await navigator.clipboard.writeText(publicIp);
      demoActions.showToast("IP Copied", publicIp, "#0a84ff");
    } catch {
      demoActions.showToast("Couldn’t copy IP", "Clipboard unavailable", "#ff453a");
    }
  };

  return (
    <div
      className="grid h-full min-h-0 grid-cols-[minmax(0,4fr)_minmax(0,6fr)] gap-3"
      style={
        {
          "--network-down": "color-mix(in srgb, var(--notch-blue) 76%, var(--notch-text))",
          "--network-up": "#48c7ab",
        } as CSSProperties
      }
    >
      <BentoCard className="grid min-h-0 content-stretch grid-rows-[28px_minmax(44px,1fr)_24px_minmax(78px,1.55fr)] gap-2 px-4 py-3.5">
        <header className="flex items-center justify-between gap-2">
          <h2 className="m-0 flex items-center gap-2 text-base font-[650]">Connection</h2>
          <button
            type="button"
            className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-notch-input border border-notch-fg/10 bg-notch-fg/5 pr-2 pl-2.5 text-notch-xs font-semibold transition-colors hover:bg-notch-fg/15 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--network-down)"
            onClick={onOpenNetworks}
          >
            Networks <ChevronRight size={13} aria-hidden="true" />
          </button>
        </header>

        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`grid size-[42px] shrink-0 place-items-center rounded-notch-panel border ${
              online
                ? "border-notch-blue/30 bg-notch-blue/15 text-(--network-down)"
                : "border-notch-fg/10 bg-notch-fg/5 text-notch-dim"
            }`}
          >
            <ConnectionIcon size={22} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[19px] leading-[1.15] font-bold tracking-tight" title={ssid || undefined}>
              {online ? ssid : "Disconnected"}
            </div>
            <div className="mt-1 text-notch-xs text-notch-dim">
              {online ? "Connected" : data.radios.wifi ? "No Wi-Fi connection" : "Wi-Fi off"}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-[auto_minmax(0,1fr)_30px] items-center gap-2 text-notch-xs text-notch-dim">
          <span>Signal strength</span>
          <meter
            className="h-1.5 w-full appearance-none [&::-webkit-meter-bar]:rounded-full [&::-webkit-meter-bar]:border-0 [&::-webkit-meter-bar]:bg-notch-fg/10 [&::-webkit-meter-optimum-value]:rounded-full [&::-webkit-meter-optimum-value]:bg-(--network-down)"
            min={0}
            max={100}
            value={quality}
            aria-label="Wi-Fi signal strength"
          />
          <strong className="text-right text-notch-text tabular-nums">{online ? quality + "%" : "—"}</strong>
        </div>

        <dl className="m-0 grid grid-rows-3">
          <div className="flex min-w-0 items-center justify-between gap-1 border-t border-notch-fg/10">
            <dt className="text-notch-xs text-notch-dim">Adapter</dt>
            <dd className="m-0 flex items-center gap-1 text-notch-xs font-semibold tabular-nums">{connected ? "Wi-Fi · " + connected.band : "—"}</dd>
          </div>
          <div className="flex min-w-0 items-center justify-between gap-1 border-t border-notch-fg/10">
            <dt className="text-notch-xs text-notch-dim">Local IP</dt>
            <dd className="m-0 flex items-center gap-1 text-notch-xs font-semibold tabular-nums">{online ? "192.168.1.9" : "—"}</dd>
          </div>
          <div className="flex min-w-0 items-center justify-between gap-1 border-t border-notch-fg/10">
            <dt className="text-notch-xs text-notch-dim">Public IP</dt>
            <dd className="m-0 flex items-center gap-1 text-notch-xs font-semibold tabular-nums">
              <button
                type="button"
                className="inline-flex min-h-7 cursor-pointer items-center justify-center gap-1 rounded-notch-micro px-1 transition-colors enabled:hover:bg-notch-fg/15 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--network-down) disabled:cursor-default disabled:text-notch-dim [&_svg]:text-notch-dim"
                disabled={!online}
                aria-label={revealPublicIp ? "Hide public IP" : "Reveal public IP"}
                aria-pressed={revealPublicIp}
                onClick={() => setRevealedSsid(revealPublicIp ? null : ssid)}
              >
                {online ? (revealPublicIp ? publicIp : "•••.•••.45.197") : "—"}
                {online && (revealPublicIp ? <EyeOff size={13} /> : <Eye size={13} />)}
              </button>
              <button
                type="button"
                className="inline-flex min-h-7 min-w-7 cursor-pointer items-center justify-center gap-1 rounded-notch-micro px-1 text-notch-dim transition-colors hover:bg-notch-fg/15 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--network-down) disabled:hidden"
                disabled={!online}
                aria-label="Copy public IP"
                title="Copy public IP"
                onClick={() => void copyPublicIp()}
              >
                <Copy size={13} aria-hidden="true" />
              </button>
            </dd>
          </div>
        </dl>
      </BentoCard>

      <BentoCard className="grid min-h-0 content-stretch grid-rows-[28px_auto_minmax(0,1fr)] gap-2.5 px-4 py-3.5">
        <header className="flex items-center justify-between gap-2">
          <h2 className="m-0 flex items-center gap-2 text-base font-[650]">
            <Activity size={16} className="text-(--network-down)" aria-hidden="true" /> Throughput
          </h2>
          <span className="rounded-notch-micro border border-notch-fg/10 px-2 py-0.5 text-notch-xs text-notch-dim tabular-nums">Mbps</span>
        </header>

        <dl className="m-0 grid grid-cols-3 border-y border-notch-fg/10 py-2 [&>div+div]:border-l [&>div+div]:border-notch-fg/10 [&>div+div]:pl-3">
          <div>
            <dt className="flex items-center gap-1 text-notch-xs leading-[1.15] text-notch-dim">
              <ArrowDown size={14} className="text-(--network-down)" aria-hidden="true" /> Download
            </dt>
            <dd className="mt-1 text-[21px] leading-none font-bold tracking-tight tabular-nums">{online ? stats.rxMbps.toFixed(1) : "—"}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-notch-xs leading-[1.15] text-notch-dim">
              <ArrowUp size={14} className="text-(--network-up)" aria-hidden="true" /> Upload
            </dt>
            <dd className="mt-1 text-[21px] leading-none font-bold tracking-tight tabular-nums">{online ? stats.txMbps.toFixed(1) : "—"}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-notch-xs leading-[1.15] text-notch-dim">Latency</dt>
            <dd className="mt-1 text-[21px] leading-none font-bold tracking-tight tabular-nums">
              {online ? <>{data.speedtest.ping}<span className="text-notch-xs font-medium tracking-normal text-notch-dim"> ms</span></> : "—"}
            </dd>
          </div>
        </dl>

        {online ? (
          <ThroughputChart
            download={stats.netHistory.length ? stats.netHistory : [stats.rxMbps]}
            upload={stats.netUploadHistory.length ? stats.netUploadHistory : [stats.txMbps]}
          />
        ) : (
          <div className="grid place-content-center justify-items-center gap-1 text-center text-notch-xs text-notch-dim">
            <WifiOff size={21} aria-hidden="true" />
            <span className="mt-0.5 text-notch-base font-[650] text-notch-text">No network traffic</span>
            <span>Connect to Wi-Fi to see throughput.</span>
          </div>
        )}
      </BentoCard>
    </div>
  );
}

function ThroughputChart({ download, upload }: { download: number[]; upload: number[] }) {
  const chartId = useId();
  const sampleCount = Math.max(download.length, upload.length);
  const maxRate = Math.max(5, Math.ceil(Math.max(...download, ...upload) / 5) * 5);
  const chartWidth = 360;
  const chartHeight = 100;
  const edge = 5;
  const baseline = chartHeight - edge;
  const plotHeight = chartHeight - edge * 2;
  const step = (chartWidth - edge * 2) / Math.max(1, sampleCount - 1);
  const series = [
    { name: "Download", samples: download, className: "text-(--network-down)", dashed: false },
    { name: "Upload", samples: upload, className: "text-(--network-up)", dashed: true },
  ];

  return (
    <figure className="m-0 grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-1" aria-labelledby={chartId}>
      <div className="grid min-h-0 grid-cols-[17px_minmax(0,1fr)] gap-1.5">
        <div className="flex flex-col justify-between text-right text-notch-xs leading-none text-notch-dim tabular-nums" aria-hidden="true">
          <span>{maxRate}</span>
          <span>{maxRate / 2}</span>
          <span>0</span>
        </div>
        <svg
          className="size-full min-h-0 overflow-visible"
          viewBox={"0 0 " + chartWidth + " " + chartHeight}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {[edge, chartHeight / 2, baseline].map((y) => (
            <line
              key={y}
              className="stroke-notch-fg/10"
              vectorEffect="non-scaling-stroke"
              x1={edge}
              x2={chartWidth - edge}
              y1={y}
              y2={y}
            />
          ))}
          {series.map(({ name, samples, className, dashed }) => {
            const startX = chartWidth - edge - (samples.length - 1) * step;
            const points = samples.map((rate, i) => ({
              x: startX + i * step,
              y: baseline - (rate / maxRate) * plotHeight,
            }));
            const coordinates = points.map(({ x, y }) => x + "," + y).join(" ");
            const first = points[0];
            const last = points[points.length - 1];

            return (
              <g key={name} className={className}>
                <polygon
                  points={first.x + "," + baseline + " " + coordinates + " " + last.x + "," + baseline}
                  fill="currentColor"
                  opacity={0.08}
                />
                <polyline
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray={dashed ? "4 3" : undefined}
                  points={coordinates}
                />
                <circle fill="currentColor" cx={last.x} cy={last.y} r={3.5} />
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption id={chartId} className="flex justify-between pl-8 text-notch-xs text-notch-dim">
        <span>Recent samples</span>
        <span>Latest</span>
        <span className="sr-only">
          Download and upload history on a shared scale from 0 to {maxRate} Mbps.
        </span>
      </figcaption>
    </figure>
  );
}
