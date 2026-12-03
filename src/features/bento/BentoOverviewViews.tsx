import { usePlayback } from "../music/Playback";
import { useMemo, useState, type ReactNode } from "react";
import {
  demoActions,
  useDemoStore,
} from "../../demo/demoStore";
import { useSettings, type ModuleId } from "../../settings/store";
import {
  ArrowDown,
  Bluetooth,
  ChevronLeft,
  ChevronRight,
  Cpu,
  MemoryStick,
  Mic,
  MicOff,
  Pause,
  Play,
  Scale,
  SkipBack,
  SkipForward,
  Sun,
  VolumeIcon,
  BentoWeatherHeroIcon,
  WeatherIcon,
  weatherLabel,
  Wifi,
  X,
  Zap,
} from "../../ui/icons";
import { IconButton } from "../../ui/primitives";
import {
  BatteryLiquid,
  BentoCard,
  BentoMiniSeekBar,
  BentoSlider,
  VinylSleeveCover,
  batteryTone,
} from "./bentoShared";
import { BentoOverviewMetric } from "./BentoOverviewMetric";

export type OverviewSubView = "grid" | "calendar" | "weather";

export function BentoOverview({
  subView,
  onChangeSubView,
  onNavigateTab,
  onOpenFullModule,
}: {
  subView: OverviewSubView;
  onChangeSubView: (sub: OverviewSubView) => void;
  onNavigateTab: (tab: "media" | "stats" | "network" | "controls") => void;
  onOpenFullModule: (mod: ModuleId) => void;
}) {
  if (subView === "calendar") {
    return (
      <BentoCalendarRingView
        onBack={() => onChangeSubView("grid")}
        onOpenWeather={() => onChangeSubView("weather")}
        onOpenFullCalendar={() => onOpenFullModule("calendar")}
      />
    );
  }
  if (subView === "weather") {
    return (
      <BentoWeatherForecastView
        onBack={() => onChangeSubView("grid")}
        onOpenCalendar={() => onChangeSubView("calendar")}
        onOpenFullWeather={() => onOpenFullModule("weather")}
      />
    );
  }

  return (
    <BentoDashboardGrid
      onOpenMedia={() => onNavigateTab("media")}
      onOpenStats={() => onNavigateTab("stats")}
      onOpenWeather={() => onChangeSubView("weather")}
      onOpenControls={() => onNavigateTab("controls")}
    />
  );
}

function BentoDashboardGrid({
  onOpenMedia,
  onOpenStats,
  onOpenWeather,
  onOpenControls,
}: {
  onOpenMedia: () => void;
  onOpenStats: () => void;
  onOpenWeather: () => void;
  onOpenControls: () => void;
}) {
  const settings = useSettings();
  const { data } = useDemoStore();
  const { track, active, playing, position, controls, dispatch } = usePlayback();

  const now = new Date();
  const hoursRaw = settings.clock24h
    ? now.getHours()
    : now.getHours() % 12 || 12;
  const hourStr = String(hoursRaw).padStart(2, "0");
  const minStr = String(now.getMinutes()).padStart(2, "0");

  const toTemp = (c: number) =>
    settings.weatherUnit === "fahrenheit"
      ? Math.round((c * 9) / 5 + 32)
      : Math.round(c);

  const progressPct =
    track.duration > 0
      ? Math.min(100, (position / track.duration) * 100)
      : 0;

  const connectedWifi = data.wifiNetworks.find((w) => w.connected);
  const { cpu, cpuHistory, memPct, memHistory, rxMbps, netHistory } = data.stats;
  const downloadMax = Math.max(15, Math.ceil(Math.max(rxMbps, ...netHistory) / 5) * 5);

  const ctrlBtn =
    "rounded-full grid place-items-center text-notch-dim hover:text-notch-text hover:bg-notch-faint transition-colors";

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Top Row: Music Card + Weather/Clock Card + 2x2 Quick Control Tiles */}
      <div className="flex-1 min-h-0 grid grid-cols-[1.9fr_1fr_1.05fr] gap-2">
        {/* Music Mini Card */}
        <BentoCard
          onClick={onOpenMedia}
          className="p-2.5 flex items-center gap-3"
          style={
            settings.colorGlow && active
              ? {
                  background: `radial-gradient(110% 100% at 88% 20%, color-mix(in srgb, var(--accent) 18%, transparent), transparent 65%), var(--notch-card)`,
                }
              : undefined
          }
        >
          <VinylSleeveCover
            artwork={track.artwork}
            alt={track.title}
            active={active}
            playing={playing}
            size={80}
          />

          <div className="min-w-0 flex-1 h-full max-h-[112px] flex flex-col justify-between">
            <div className="min-w-0">
              <div className="text-notch-micro font-semibold uppercase tracking-[0.14em] text-notch-blue truncate">
                {active ? track.app : "MEDIA"}
              </div>
              <div className="bidi-plain text-notch-lg font-bold leading-tight truncate mt-1">
                {active ? track.title : "Nothing playing"}
              </div>
              <div className="bidi-plain text-notch-sm text-notch-dim truncate mt-0.5">
                {active ? track.artist : "Tap to open player"}
              </div>
            </div>

            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dispatch({ action: "previous" });
                }}
                disabled={!controls.previous}
                title="Previous"
                className={`size-7 ${ctrlBtn}`}
              >
                <SkipBack className="size-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dispatch({ action: "toggle" });
                }}
                disabled={!controls.toggle}
                title="Play / Pause"
                className="size-10 rounded-full grid place-items-center text-notch-text bg-notch-blue/34 border border-notch-blue/55 shadow-[0_0_0_4px_color-mix(in_srgb,var(--notch-blue)_14%,transparent),0_4px_14px_color-mix(in_srgb,var(--notch-blue)_30%,transparent)] hover:brightness-125 active:scale-95 transition"
              >
                {playing ? (
                  <Pause className="size-4 fill-current" />
                ) : (
                  <Play className="size-4 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dispatch({ action: "next" });
                }}
                disabled={!controls.next}
                title="Next"
                className={`size-7 ${ctrlBtn}`}
              >
                <SkipForward className="size-4 fill-current" />
              </button>
            </div>

            <BentoMiniSeekBar
              key={track.id}
              progressPct={progressPct}
              accentColor="var(--notch-blue)"
              onPrepareSeek={() => dispatch({ action: "prepare" })}
              onSeekFrac={controls.seek ? (frac) => dispatch({ action: "seek", millis: Math.round(frac * track.duration * 1000) }) : undefined}
            />
          </div>
        </BentoCard>

        {/* Weather + Stacked 2-line Clock: one card, one action */}
        <BentoCard
          onClick={onOpenWeather}
          title="Open forecast"
          className="px-3.5 py-2.5 flex items-stretch justify-between gap-2"
        >
          <div className="min-w-0 flex-1 flex flex-col justify-between text-left py-0.5">
            <BentoWeatherHeroIcon
              code={data.weather.current.code}
              day={data.weather.current.day}
              className="size-8 text-notch-cyan flex-none"
            />
            <div className="min-w-0">
              <div className="text-[40px] font-light leading-[0.95] tabular-nums tracking-[-0.03em] text-notch-text">
                {toTemp(data.weather.current.temp)}°
              </div>
              <div className="text-notch-sm font-medium leading-tight text-notch-text truncate mt-1.5">
                {weatherLabel(data.weather.current.code)}
              </div>
              <div className="text-notch-caption leading-tight text-notch-dim truncate mt-0.5">
                {data.weather.location.name}
              </div>
            </div>
          </div>

          <div className="flex-none flex flex-col items-end justify-center tabular-nums select-none pr-0.5">
            <span className="text-[44px] font-light leading-[0.88] tracking-[-0.03em] text-notch-text">
              {hourStr}
            </span>
            <span className="text-[31px] font-light leading-[0.95] tracking-[-0.02em] text-notch-cyan mt-1">
              {minStr}
            </span>
          </div>
        </BentoCard>

        {/* 2x2 Quick Toggles */}
        <div className="grid grid-cols-2 grid-rows-2 gap-2 min-h-0">
          <QuickTile
            icon={<Wifi className="size-5.5" />}
            title="Wi-Fi"
            sub={data.radios.wifi ? (connectedWifi?.ssid ?? "On") : "Off"}
            tone={data.radios.wifi ? "active" : "default"}
            onClick={() => demoActions.toggleRadio("wifi")}
          />
          <QuickTile
            icon={<Bluetooth className="size-5.5" />}
            title="Bluetooth"
            sub={data.radios.bluetooth ? "On" : "Off"}
            tone={data.radios.bluetooth ? "active" : "default"}
            onClick={() => demoActions.toggleRadio("bluetooth")}
          />
          <QuickTile
            icon={
              data.power.charging ? (
                <Zap className="size-5.5" />
              ) : (
                <Scale className="size-5.5" />
              )
            }
            title={`${data.power.level}%`}
            sub={
              data.power.charging
                ? "Charging"
                : data.power.level <= 20
                  ? "Power saving"
                  : "Balanced"
            }
            tone="default"
            neutralIcon
            liquid={
              <BatteryLiquid
                level={data.power.level}
                charging={data.power.charging}
              />
            }
            borderColor={`color-mix(in srgb, ${
              batteryTone(data.power.level, data.power.charging).color
            } 50%, transparent)`}
            onClick={onOpenControls}
          />
          <QuickTile
            icon={
              data.mic.muted ? (
                <MicOff className="size-5.5" />
              ) : (
                <Mic className="size-5.5" />
              )
            }
            title="Mic"
            sub={data.mic.muted ? "Muted" : "Live"}
            tone={data.mic.muted ? "danger" : "active"}
            onClick={() => demoActions.toggleMic()}
          />
        </div>
      </div>

      {/* Bottom Row: Volume/Brightness Sliders + 3 Telemetry Sparkline Cards */}
      <div className="h-[88px] flex-none grid grid-cols-[1.9fr_2.05fr] gap-2">
        <BentoCard className="px-3.5 py-2 flex flex-col justify-center gap-1.5">
          <BentoSlider
            icon={
              <VolumeIcon
                level={data.volume.level}
                muted={data.volume.muted}
                className="size-4"
              />
            }
            value={data.volume.level}
            muted={data.volume.muted}
            onIconClick={() => demoActions.toggleMute(false)}
            iconTitle="Master Volume (click to mute)"
            onChange={(v) => demoActions.setVolume(v, false)}
          />
          <BentoSlider
            icon={<Sun className="size-4" />}
            value={data.brightness.level}
            min={5}
            max={100}
            iconTitle="Display Brightness"
            onChange={(v) => demoActions.setBrightness(v, false)}
          />
        </BentoCard>

        <div className="grid grid-cols-3 gap-2">
          <BentoOverviewMetric
            kind="cpu"
            label="CPU"
            icon={<Cpu size={12} />}
            value={cpu}
            history={cpuHistory}
            onOpenStats={onOpenStats}
          />
          <BentoOverviewMetric
            kind="memory"
            label="Memory"
            icon={<MemoryStick size={12} />}
            value={memPct}
            history={memHistory}
            onOpenStats={onOpenStats}
          />
          <BentoOverviewMetric
            kind="download"
            label="Download"
            icon={<ArrowDown size={12} />}
            value={rxMbps}
            history={netHistory}
            max={downloadMax}
            onOpenStats={onOpenStats}
          />
        </div>
      </div>
    </div>
  );
}

function QuickTile({
  icon,
  title,
  sub,
  tone,
  neutralIcon = false,
  liquid,
  borderColor,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  sub: string;
  tone: "default" | "active" | "danger";
  neutralIcon?: boolean;
  /** Animated fill rendered behind the content (e.g. battery liquid). */
  liquid?: ReactNode;
  borderColor?: string;
  onClick: () => void;
}) {
  const iconCls = neutralIcon
    ? "text-notch-text"
    : tone === "active"
      ? "text-notch-blue"
      : tone === "danger"
        ? "text-notch-red"
        : "text-notch-dim";
  const onFill = liquid
    ? "[text-shadow:0_1px_3px_rgba(0,0,0,0.45)]"
    : "";

  return (
    <BentoCard
      onClick={onClick}
      tone={tone}
      className="px-2.5 py-2 flex flex-col justify-between"
      style={borderColor ? { borderColor } : undefined}
    >
      {liquid}
      <span className={`relative flex-none ${iconCls} ${onFill}`}>{icon}</span>
      <div className={`relative leading-tight min-w-0 ${onFill}`}>
        <div className="text-notch-sm font-semibold tabular-nums truncate">
          {title}
        </div>
        <div
          className={`text-notch-2xs truncate mt-px ${
            liquid ? "text-notch-text opacity-80" : "text-notch-dim"
          }`}
        >
          {sub}
        </div>
      </div>
    </BentoCard>
  );
}

type RingMode = "day" | "year" | "battery";

function BentoLeftRingColumn({
  ringMode,
  onCycleRing,
  onOpenWeather,
}: {
  ringMode: RingMode;
  onCycleRing: () => void;
  onOpenWeather: () => void;
}) {
  const settings = useSettings();
  const { data } = useDemoStore();
  const now = new Date();
  const dayNum = now.getDate();
  const weekdayLong = now
    .toLocaleDateString([], { weekday: "long" })
    .toUpperCase();
  const monthYear = now.toLocaleDateString([], {
    month: "long",
    year: "numeric",
  });

  // Compute day-of-year percentage
  const startOfYear = new Date(now.getFullYear(), 0, 1).getTime();
  const endOfYear = new Date(now.getFullYear() + 1, 0, 1).getTime();
  const yearPct = Math.max(
    1,
    Math.min(
      100,
      Math.round(((now.getTime() - startOfYear) / (endOfYear - startOfYear)) * 100),
    ),
  );
  const dayFraction =
    (now.getHours() * 60 + now.getMinutes()) / (24 * 60);

  const ringFrac =
    ringMode === "day"
      ? Math.max(0.08, dayFraction)
      : ringMode === "year"
        ? yearPct / 100
        : data.power.level / 100;

  const r = 42;
  const cx = 52;
  const cy = 52;
  const circumference = 2 * Math.PI * r;
  const angleRad = (ringFrac * 360 - 90) * (Math.PI / 180);
  const dotX = cx + r * Math.cos(angleRad);
  const dotY = cy + r * Math.sin(angleRad);

  const toTemp = (c: number) =>
    settings.weatherUnit === "fahrenheit"
      ? Math.round((c * 9) / 5 + 32)
      : Math.round(c);

  return (
    <div className="w-[172px] flex-none border-r border-notch-fg/8 pr-3 flex flex-col items-center justify-between py-1">
      <button
        type="button"
        onClick={onCycleRing}
        title="Click to switch ring (Day / Year / Battery)"
        className="relative size-32 rounded-full grid place-items-center group cursor-pointer"
      >
        <svg viewBox="0 0 104 104" className="size-full">
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="rgba(var(--notch-fg), 0.14)"
            strokeWidth="4.5"
          />
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="var(--notch-blue)"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - ringFrac)}
            transform={`rotate(-90 ${cx} ${cy})`}
            className="transition-[stroke-dashoffset] duration-500 ease-out"
          />
          <circle
            cx={dotX}
            cy={dotY}
            r="3.8"
            fill="var(--notch-blue)"
            className="transition-all duration-500"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center @container">
          {ringMode === "day" ? (
            <span className="text-[30px] font-bold leading-none tabular-nums">
              {dayNum}
            </span>
          ) : ringMode === "year" ? (
            <>
              <span className="text-notch-kpi font-bold leading-none tabular-nums">
                {yearPct}%
              </span>
              <span className="text-notch-micro font-semibold tracking-widest uppercase text-notch-dim mt-1 @max-[76px]:hidden">
                OF {now.getFullYear()}
              </span>
            </>
          ) : (
            <>
              <span className="text-notch-kpi font-bold leading-none tabular-nums">
                {data.power.level}%
              </span>
              <span className="text-notch-micro font-semibold tracking-widest uppercase text-notch-dim mt-1 @max-[76px]:hidden">
                {data.power.charging ? "CHARGING" : "BATTERY"}
              </span>
            </>
          )}
        </div>
      </button>

      <div className="text-center leading-tight">
        <div className="text-notch-micro font-bold tracking-[0.14em] text-notch-blue">
          {weekdayLong}
        </div>
        <div className="text-notch-xs text-notch-dim mt-0.5">
          {monthYear}
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenWeather}
        className="w-full px-2.5 py-1.5 rounded-full bg-notch-fg/5 border border-notch-border hover:bg-notch-fg/10 flex items-center justify-center gap-1.5 text-notch-xs transition-colors"
      >
        <WeatherIcon
          code={data.weather.current.code}
          day={data.weather.current.day}
          className="size-3.5 text-notch-blue flex-none"
        />
        <span className="font-bold tabular-nums">
          {toTemp(data.weather.current.temp)}°
        </span>
        <span className="text-notch-dim truncate">
          {weatherLabel(data.weather.current.code)}
        </span>
      </button>
    </div>
  );
}

function BentoCalendarRingView({
  onBack,
  onOpenWeather,
  onOpenFullCalendar,
}: {
  onBack: () => void;
  onOpenWeather: () => void;
  onOpenFullCalendar: () => void;
}) {
  const { data } = useDemoStore();
  const [ringMode, setRingMode] = useState<RingMode>("day");
  const [today] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  });
  const [cursorMonth, setCursorMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [selectedTs, setSelectedTs] = useState(() => today.getTime());

  const cycleRing = () =>
    setRingMode((m) => (m === "day" ? "year" : m === "year" ? "battery" : "day"));

  const gridCells = useMemo(() => {
    const y = cursorMonth.getFullYear();
    const m = cursorMonth.getMonth();
    const firstDow = new Date(y, m, 1).getDay(); // SU=0..SA=6
    const start = new Date(y, m, 1 - firstDow);
    const todayTs = today.getTime();
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const ts = d.getTime();
      const dayEnd = ts + 86_400_000 - 1;
      const hasEv = data.events.some((ev) => ev.end >= ts && ev.start <= dayEnd);
      return {
        ts,
        num: d.getDate(),
        inMonth: d.getMonth() === m,
        isToday: ts === todayTs,
        row: Math.floor(i / 7),
        hasEv,
      };
    });
  }, [cursorMonth, data.events, today]);

  const selectedDateLabel = new Date(selectedTs).toLocaleDateString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const todayRow = gridCells.find((c) => c.isToday)?.row ?? -1;

  return (
    <BentoCard className="h-full p-3 flex gap-3.5">
      <BentoLeftRingColumn
        ringMode={ringMode}
        onCycleRing={cycleRing}
        onOpenWeather={onOpenWeather}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-baseline gap-1.5">
            <span className="text-notch-lg font-bold">
              {cursorMonth.toLocaleDateString([], { month: "long" })}
            </span>
            <span className="text-notch-lg text-notch-dim">
              {cursorMonth.getFullYear()}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <IconButton
              size="sm"
              tone="ghost"
              onClick={() =>
                setCursorMonth(
                  (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1),
                )
              }
            >
              <ChevronLeft className="size-3.5" />
            </IconButton>
            <IconButton
              size="sm"
              tone="ghost"
              onClick={() =>
                setCursorMonth(
                  (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1),
                )
              }
            >
              <ChevronRight className="size-3.5" />
            </IconButton>
            <IconButton
              size="sm"
              tone="ghost"
              onClick={onBack}
              title="Back to Overview"
              className="ml-1"
            >
              <X className="size-3.5" />
            </IconButton>
          </div>
        </div>

        <div className="grid grid-cols-7 text-center text-notch-micro font-bold uppercase tracking-wider text-notch-dim mb-1">
          {["SU", "MO", "TU", "WE", "TH", "FR", "SA"].map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>

        <div className="flex-1 min-h-0 flex flex-col justify-between gap-0.5">
          {Array.from({ length: 6 }, (_, rowIdx) => {
            const rowCells = gridCells.slice(rowIdx * 7, rowIdx * 7 + 7);
            const isCurrentWeek = rowIdx === todayRow;
            return (
              <div
                key={rowIdx}
                className={`grid grid-cols-7 items-center rounded-full ${
                  isCurrentWeek ? "bg-notch-fg/5" : ""
                }`}
              >
                {rowCells.map((cell) => {
                  const sel = cell.ts === selectedTs;
                  return (
                    <button
                      key={cell.ts}
                      type="button"
                      onClick={() => setSelectedTs(cell.ts)}
                      className="h-7 flex items-center justify-center relative group"
                    >
                      <span
                        className={`size-6 rounded-full grid place-items-center text-notch-caption tabular-nums transition-colors ${
                          cell.isToday
                            ? "bg-notch-blue text-white font-bold"
                            : sel
                              ? "border border-notch-fg/50 font-semibold"
                              : cell.inMonth
                                ? "font-medium hover:bg-notch-faint"
                                : "text-notch-dim opacity-40 hover:bg-notch-faint"
                        }`}
                      >
                        {cell.num}
                      </span>
                      {cell.hasEv && !cell.isToday && (
                        <span className="absolute bottom-0 size-1 rounded-full bg-notch-blue" />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-1.5 mt-1 border-t border-notch-fg/8">
          <span className="text-notch-xs font-medium truncate">
            {selectedDateLabel}
          </span>
          <button
            type="button"
            onClick={onOpenFullCalendar}
            className="px-2.5 h-7 rounded-full bg-notch-fg/10 hover:bg-notch-fg/15 text-notch-caption font-semibold transition-colors"
          >
            Open calendar
          </button>
        </div>
      </div>
    </BentoCard>
  );
}

function BentoWeatherForecastView({
  onBack,
  onOpenCalendar,
  onOpenFullWeather,
}: {
  onBack: () => void;
  onOpenCalendar: () => void;
  onOpenFullWeather: () => void;
}) {
  const settings = useSettings();
  const { data } = useDemoStore();
  const [ringMode, setRingMode] = useState<RingMode>("day");
  const w = data.weather;

  const toTemp = (c: number) =>
    settings.weatherUnit === "fahrenheit"
      ? Math.round((c * 9) / 5 + 32)
      : Math.round(c);

  return (
    <BentoCard className="h-full p-3 flex gap-3.5">
      <BentoLeftRingColumn
        ringMode={ringMode}
        onCycleRing={() =>
          setRingMode((m) => (m === "day" ? "year" : m === "year" ? "battery" : "day"))
        }
        onOpenWeather={onOpenFullWeather}
      />

      <div className="flex-1 min-w-0 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-notch-lg font-bold">Forecast</span>
            <span className="text-base text-notch-blue font-medium truncate">
              {w.location.name}
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-none">
            <button
              type="button"
              onClick={onOpenCalendar}
              className="px-2.5 h-7 rounded-full bg-notch-fg/10 hover:bg-notch-fg/15 text-notch-caption font-semibold"
            >
              Calendar
            </button>
            <IconButton
              size="sm"
              tone="ghost"
              onClick={onBack}
              title="Back to Overview"
            >
              <X className="size-3.5" />
            </IconButton>
          </div>
        </div>

        {/* Next Hours */}
        <div>
          <div className="text-notch-micro font-bold uppercase tracking-[0.08em] text-notch-dim mb-1.5">
            NEXT HOURS
          </div>
          <div className="grid grid-cols-8 gap-1 text-center">
            {w.hourly.slice(0, 8).map((h, i) => {
              const hr = new Date(h.time).getHours();
              const label =
                i === 0
                  ? "Now"
                  : settings.clock24h
                    ? `${hr}:00`
                    : `${hr % 12 || 12} ${hr >= 12 ? "PM" : "AM"}`;
              return (
                <div key={h.time} className="flex flex-col items-center gap-1">
                  <span className="text-notch-micro text-notch-dim">
                    {label}
                  </span>
                  <WeatherIcon
                    code={h.code}
                    day={h.day}
                    className="size-4 text-notch-blue"
                  />
                  <span className="text-notch-xs font-bold tabular-nums">
                    {toTemp(h.temp)}°
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="h-px bg-notch-faint" />

        {/* Next Days */}
        <div>
          <div className="text-notch-micro font-bold uppercase tracking-[0.08em] text-notch-dim mb-1.5">
            NEXT DAYS
          </div>
          <div className="grid grid-cols-5 gap-1.5 text-center">
            {w.daily.slice(0, 5).map((d, i) => (
              <div key={d.date} className="flex flex-col items-center gap-1">
                <span className="text-notch-2xs text-notch-dim">
                  {i === 0
                    ? "Today"
                    : new Date(`${d.date}T12:00`).toLocaleDateString([], {
                        weekday: "short",
                      })}
                </span>
                <WeatherIcon
                  code={d.code}
                  day
                  className="size-4 text-notch-blue"
                />
                <div className="flex flex-col leading-tight tabular-nums">
                  <span className="text-notch-xs font-bold">
                    {toTemp(d.max)}°
                  </span>
                  <span className="text-notch-micro text-notch-dim">
                    {toTemp(d.min)}°
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </BentoCard>
  );
}
