import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { BentoNetworkSubView } from "../../shell/useNotchState";
import { Bluetooth, DeviceIcon, Lock, Radar, RotateCw, Wifi, X } from "../../ui/icons";
import { IconButton, Segmented, ToggleSwitch } from "../../ui/primitives";
import { BentoSpeedTest } from "./BentoSpeedTest";
import { BentoCard } from "./bentoShared";

const DISCOVERY_VARS = {
  "--discovery-accent": "color-mix(in srgb, var(--notch-blue) 72%, var(--notch-text))",
  "--discovery-dim": "color-mix(in srgb, var(--notch-dim) 80%, var(--notch-text))",
} as CSSProperties;

const SCAN_MS = 1800;
const RADAR_PILL_WIDTH = 150;
const RADAR_QUADRANTS = 4;
type DiscoveryView = Exclude<BentoNetworkSubView, "monitor">;

const DISCOVERY_TABS: { view: DiscoveryView; label: string }[] = [
  { view: "radar", label: "Wi-Fi" },
  { view: "bluetooth", label: "Bluetooth" },
  { view: "speed", label: "Speed test" },
];

export function BentoNetworkDiscovery({
  view,
  onChangeView,
}: {
  view: DiscoveryView;
  onChangeView: (view: BentoNetworkSubView) => void;
}) {
  const { data } = useDemoStore();
  const radio = view === "radar" ? "wifi" : "bluetooth";

  return (
    <BentoCard
      className={`flex h-full flex-col gap-2.5 px-3 py-2.5 ${view === "radar" ? "isolate" : ""}`}
      style={{ ...DISCOVERY_VARS, "--scan-duration": SCAN_MS + "ms" } as CSSProperties}
    >
      <header
        className={`flex flex-none items-center justify-between gap-2 ${
          view === "radar" ? "relative z-2 min-h-8" : ""
        }`}
      >
        <Segmented<DiscoveryView>
          ariaLabel="Network views"
          value={view}
          onChange={onChangeView}
          className={`border border-notch-fg/10 ${
            view === "radar" ? "bg-notch-bg/65!" : "bg-notch-fg/5!"
          }`}
          options={DISCOVERY_TABS.map((tab) => ({ id: tab.view, label: tab.label }))}
        />
        <div
          className={`flex items-center gap-3 ${
            view === "radar" ? "relative z-2 min-h-8 rounded-notch-input bg-notch-bg/65 py-0.5 pr-1 pl-2" : ""
          }`}
        >
          {view !== "speed" && (
            <ToggleSwitch
              label={radio === "wifi" ? "Wi-Fi radio" : "Bluetooth radio"}
              checked={data.radios[radio]}
              onChange={() => demoActions.toggleRadio(radio)}
            />
          )}
          <IconButton
            size="md"
            aria-label="Back to Network Monitor"
            title="Back to Network Monitor"
            onClick={() => onChangeView("monitor")}
          >
            <X size={15} aria-hidden="true" />
          </IconButton>
        </div>
      </header>
      {view === "radar" && <WifiRadar enabled={data.radios.wifi} />}
      {view === "bluetooth" && <BluetoothDevices enabled={data.radios.bluetooth} />}
      {view === "speed" && <BentoSpeedTest />}
    </BentoCard>
  );
}

function useDiscoveryScan(enabled: boolean) {
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    if (!scanning) return;
    if (!enabled) {
      setScanning(false);
      return;
    }
    const timeout = window.setTimeout(() => setScanning(false), SCAN_MS);
    return () => window.clearTimeout(timeout);
  }, [enabled, scanning]);

  return { scanning: enabled && scanning, start: () => setScanning(true) };
}

function ScanButton({
  scanning,
  enabled,
  onClick,
}: {
  scanning: boolean;
  enabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="inline-flex min-h-[29px] min-w-[76px] cursor-pointer items-center justify-center gap-1.5 rounded-notch-input border border-notch-blue/45 bg-[color-mix(in_srgb,var(--notch-blue)_21%,var(--notch-bg))] px-2.5 text-notch-xs font-[650] text-notch-text transition hover:enabled:brightness-118 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--discovery-accent) disabled:cursor-default disabled:opacity-70"
      disabled={!enabled || scanning}
      onClick={onClick}
    >
      <RotateCw size={14} className={scanning ? "animate-discovery-spin motion-reduce:animate-none" : undefined} aria-hidden="true" />
      {scanning ? "Scanning…" : "Scan"}
    </button>
  );
}

function randomRadarDirections() {
  const quadrants = Array.from({ length: RADAR_QUADRANTS }, (_, index) => index);
  for (let index = quadrants.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [quadrants[index], quadrants[other]] = [quadrants[other], quadrants[index]];
  }
  return quadrants.map((quadrant) => ({
    horizontal: quadrant % 2 === 0 ? -1 : 1,
    vertical: quadrant < 2 ? -1 : 1,
    offset: Math.random(),
  }));
}

function WifiRadar({ enabled }: { enabled: boolean }) {
  const { data } = useDemoStore();
  const { scanning, start } = useDiscoveryScan(enabled);
  const [directions, setDirections] = useState(randomRadarDirections);
  const [fieldSize, setFieldSize] = useState({ width: 0, height: 0 });
  const stageRef = useRef<HTMLDivElement>(null);
  const connected = enabled ? data.wifiNetworks.find((network) => network.connected) : undefined;
  const nearby = enabled ? data.wifiNetworks.filter((network) => !network.connected) : [];
  const farRadius = fieldSize.width / 2 - RADAR_PILL_WIDTH / 2 - 10;
  const nearRadius = 96;
  const maxY = Math.min(43, fieldSize.height / 2 - 18);
  const plotPills = nearby.length <= directions.length && farRadius > nearRadius && maxY >= 19;

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = stage;
      setFieldSize((size) => size.width === width && size.height === height ? size : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const pillStyle = (quality: number, index: number): CSSProperties => {
    if (!plotPills) {
      const stagger = index / Math.max(1, nearby.length) * SCAN_MS;
      return { "--radar-reveal": stagger + "ms" } as CSSProperties;
    }
    const { horizontal, vertical, offset } = directions[index];
    const strength = Math.min(100, Math.max(0, quality)) / 100;
    const radius = farRadius - strength * (farRadius - nearRadius);
    // Opposite lanes leave room for the origin and keep pills clear of each other.
    const y = vertical * (19 + offset * (maxY - 19));
    const x = horizontal * Math.sqrt(radius ** 2 - y ** 2);
    const bearing = (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI);
    return {
      left: `calc(50% + ${x}px)`,
      top: `calc(50% + ${y}px)`,
      "--radar-reveal": bearing / (2 * Math.PI) * SCAN_MS + "ms",
    } as CSSProperties;
  };

  return (
    <>
      <div className="relative min-h-0 flex-1" ref={stageRef}>
        <div
          className={`pointer-events-none absolute inset-0 grid place-items-center ${enabled ? "" : "opacity-25"}`}
          style={{
            maskImage:
              "linear-gradient(to right, transparent, #000 16%, #000 84%, transparent), linear-gradient(to bottom, transparent, #000 20%, #000 80%, transparent)",
            maskComposite: "intersect",
            background:
              "repeating-radial-gradient(circle, transparent 0 28px, color-mix(in srgb, var(--notch-blue) 28%, transparent) 29px 30px), radial-gradient(ellipse, color-mix(in srgb, var(--notch-blue) 12%, transparent), transparent 72%)",
          }}
          aria-hidden="true"
        >
          {scanning && (
            <div
              className="animate-radar-sweep absolute top-1/2 left-1/2 aspect-square w-[110%] motion-reduce:hidden"
              style={{
                background:
                  "conic-gradient(from -62deg, transparent 0deg, color-mix(in srgb, var(--notch-blue) 28%, transparent) 60deg, var(--discovery-accent) 62deg, transparent 62.5deg)",
                maskImage: "radial-gradient(circle closest-side, #000 60%, transparent)",
              }}
            />
          )}
          <span className="relative grid size-[30px] place-items-center rounded-full border border-notch-blue/45 bg-[color-mix(in_srgb,var(--notch-blue)_18%,var(--notch-bg))] text-(--discovery-accent)">
            <Radar size={17} />
          </span>
        </div>
        {nearby.length > 0 ? (
          <div
            className={`thin-scrollbar relative z-1 h-full ${
              plotPills ? "" : "flex flex-wrap content-center justify-center gap-1.5 overflow-auto p-1.5"
            }`}
            style={{ "--radar-pill-width": RADAR_PILL_WIDTH + "px" } as CSSProperties}
          >
            {nearby.map((network, index) => (
              <button
                key={network.ssid}
                type="button"
                className={`inline-flex h-[28px] max-w-[min(100%,var(--radar-pill-width))] cursor-pointer items-center gap-1.5 rounded-full border border-notch-blue/25 bg-[color-mix(in_srgb,var(--notch-bg)_89%,var(--notch-blue))] px-2 text-notch-xs text-notch-text hover:enabled:brightness-118 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--discovery-accent) disabled:cursor-default ${
                  plotPills ? "absolute w-max -translate-x-1/2 -translate-y-1/2" : ""
                } ${
                  !scanning && plotPills ? "transition-[left,top] duration-220 ease-out motion-reduce:transition-none" : ""
                } ${scanning ? "animate-radar-reveal motion-reduce:animate-none!" : ""}`}
                aria-label={`Connect to ${network.ssid}, signal ${network.quality}%${network.secure ? ", secured" : ""}`}
                title={network.ssid}
                style={pillStyle(network.quality, index)}
                disabled={scanning}
                onClick={() => demoActions.connectWifi(network.ssid)}
              >
                <Wifi size={14} className="shrink-0 text-(--discovery-accent)" aria-hidden="true" />
                <span className="truncate font-[650]">{network.ssid}</span>
                <span className="shrink-0 text-notch-micro text-(--discovery-dim) tabular-nums">{network.quality}%</span>
                {network.secure && <Lock size={11} className="shrink-0 text-(--discovery-accent)" aria-hidden="true" />}
              </button>
            ))}
          </div>
        ) : (
          <div className="relative grid h-full content-end justify-items-center pb-1.5 text-notch-xs text-(--discovery-dim)" role="status">
            {scanning ? "Scanning for networks…" : enabled ? "No other networks nearby" : "Turn on Wi-Fi to scan"}
          </div>
        )}
      </div>

      <footer className="relative z-2 flex min-h-8 flex-none items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Wifi size={17} className="shrink-0 text-(--discovery-accent)" aria-hidden="true" />
          <div className="min-w-0">
            <strong className="block truncate text-notch-base leading-tight font-[650]" title={connected?.ssid}>
              {connected?.ssid ?? "No Wi-Fi connection"}
            </strong>
            <span className="mt-0.5 block text-notch-2xs whitespace-nowrap text-(--discovery-dim)">
              {connected ? `Connected · ${connected.band} · ${connected.quality}% signal` : enabled ? "Choose a network on the radar" : "Wi-Fi adapter is off"}
            </span>
          </div>
          {connected && (
            <div className="ml-1 flex items-center gap-1">
              <button
                type="button"
                className="min-h-6 cursor-pointer rounded-notch-control bg-notch-fg/8 px-2 text-notch-xs font-semibold hover:brightness-118 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--discovery-accent)"
                onClick={() => demoActions.connectWifi(connected.ssid)}
              >
                Disconnect
              </button>
              <button
                type="button"
                className="min-h-6 cursor-pointer rounded-notch-control bg-notch-fg/8 px-2 text-notch-xs font-semibold hover:brightness-118 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--discovery-accent)"
                onClick={() => demoActions.forgetWifi(connected.ssid)}
              >
                Forget
              </button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="block text-notch-2xs text-(--discovery-dim)" role="status">
            {scanning ? "Scanning nearby" : enabled ? `${nearby.length} nearby` : "Wi-Fi off"}
          </span>
          <ScanButton
            scanning={scanning}
            enabled={enabled}
            onClick={() => {
              setDirections(randomRadarDirections());
              start();
            }}
          />
        </div>
      </footer>
    </>
  );
}

function BluetoothDevices({ enabled }: { enabled: boolean }) {
  const { data } = useDemoStore();
  const { scanning, start } = useDiscoveryScan(enabled);
  const devices = enabled ? data.bluetooth : [];
  const connectedCount = devices.filter((device) => device.connected).length;

  return (
    <>
      {devices.length > 0 ? (
        <div
          className="thin-scrollbar grid min-h-0 flex-1 auto-rows-[minmax(132px,1fr)] grid-cols-4 gap-2 overflow-auto"
        >
          {devices.map((device) => (
            <article
              key={device.id}
              className={`grid min-w-0 grid-rows-[minmax(42px,1fr)_auto_auto_25px] items-center justify-items-center gap-1 rounded-notch-panel border border-notch-fg/10 bg-notch-fg/5 p-2 ${
                scanning && !device.connected
                  ? "animate-[radar-reveal_180ms_ease-out_calc(var(--scan-duration)*0.66)_both] motion-reduce:animate-none!"
                  : ""
              }`}
            >
              <div
                className={`grid h-[44px] w-[50px] place-items-center rounded-notch-panel ${
                  device.connected ? "bg-notch-blue/15 text-(--discovery-accent)" : "text-(--discovery-dim)"
                }`}
              >
                <DeviceIcon kind={device.kind} className="size-10" />
              </div>
              <strong className="max-w-full truncate text-notch-base font-[650]" title={device.name}>
                {device.name}
              </strong>
              <div className="flex items-center gap-2 text-notch-2xs text-(--discovery-dim)">
                <span>{device.connected ? "Connected" : "Paired"}</span>
                <span
                  className="flex items-center gap-1 tabular-nums"
                  aria-label={`Battery ${device.battery}%`}
                >
                  <span
                    className='relative mr-0.5 block h-[8px] w-[14px] rounded-[2px] border border-current p-px after:absolute after:top-px after:right-[-3px] after:h-[4px] after:w-px after:rounded-[1px] after:bg-current after:content-[""]'
                    aria-hidden="true"
                  >
                    <span
                      className={`block h-full rounded-[1px] ${device.battery <= 20 ? "bg-notch-red" : "bg-notch-green"}`}
                      style={{ width: device.battery + "%" }}
                    />
                  </span>
                  {device.battery}%
                </span>
              </div>
              <button
                type="button"
                className={`min-h-6 w-full cursor-pointer rounded-notch-control px-2 text-notch-xs font-semibold hover:enabled:brightness-118 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--discovery-accent) disabled:cursor-default ${
                  device.connected ? "bg-notch-fg/8" : "bg-notch-blue/25"
                }`}
                disabled={scanning}
                aria-label={`${device.connected ? "Disconnect" : "Connect"} ${device.name}`}
                onClick={() => demoActions.toggleBtDevice(device.id)}
              >
                {device.connected ? "Disconnect" : "Connect"}
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="relative grid min-h-0 flex-1 place-content-center justify-items-center gap-2 overflow-hidden rounded-notch-panel border border-notch-fg/10 bg-black/15 text-notch-xs text-(--discovery-dim)">
          <Bluetooth size={24} aria-hidden="true" />
          <span>{scanning ? "Searching for devices" : enabled ? "No Bluetooth devices found" : "Turn on Bluetooth to scan"}</span>
        </div>
      )}
      <footer className="flex flex-none items-center justify-between gap-2">
        <span className="block text-notch-2xs text-(--discovery-dim)" role="status">
          {scanning ? "Searching for devices…" : enabled ? `${devices.length} devices · ${connectedCount} connected` : "Bluetooth off"}
        </span>
        <ScanButton scanning={scanning} enabled={enabled} onClick={start} />
      </footer>
    </>
  );
}
