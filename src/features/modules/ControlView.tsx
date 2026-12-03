import { useState, type CSSProperties } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { updateSettings, useSettings } from "../../settings/store";
import {
  Bluetooth,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Eye,
  Lock,
  Mic,
  MicOff,
  Moon,
  Plane,
  Sun,
  VolumeIcon,
  Wifi,
} from "../../ui/icons";

const CONTROL_SLIDER_CLS =
  "min-w-0 flex-1 cursor-pointer appearance-none h-6 border-0 rounded-full bg-transparent [--slider-accent:var(--color-win-accent)] [--slider-track:linear-gradient(to_right,var(--slider-accent)_var(--slider-progress),color-mix(in_srgb,var(--color-notch-fg)_16%,transparent)_var(--slider-progress))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--slider-accent) [&::-webkit-slider-runnable-track]:h-2 [&::-webkit-slider-runnable-track]:border-0 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-(image:--slider-track) [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:size-[15px] [&::-webkit-slider-thumb]:-mt-[3.5px] [&::-webkit-slider-thumb]:border-0 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-(--slider-accent) [&::-moz-range-track]:h-2 [&::-moz-range-track]:border-0 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-(image:--slider-track) [&::-moz-range-thumb]:size-[15px] [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-(--slider-accent)";

const MIN_BRIGHTNESS = 5;
const MAX_PERCENT = 100;

export default function ControlView({ onOpenTab }: ModuleViewProps) {
  const { data } = useDemoStore();
  const settings = useSettings();
  const [devicesOpen, setDevicesOpen] = useState(false);
  const brightnessProgress =
    ((data.brightness.level - MIN_BRIGHTNESS) / (MAX_PERCENT - MIN_BRIGHTNESS)) * 100;
  const volumeLevel = data.volume.muted ? 0 : data.volume.level;

  if (devicesOpen) {
    return (
      <div className="h-full flex flex-col gap-2.5 pt-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDevicesOpen(false)}
            className="size-8 rounded-notch-input bg-notch-faint hover:bg-notch-fg/15 grid place-items-center"
          >
            <ChevronLeft className="size-3.5" />
          </button>
          <span className="text-base font-bold">Audio Devices</span>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-[1.2fr_1fr] gap-3">
          <div className="flex flex-col gap-1.5 min-h-0">
            <div className="text-notch-2xs uppercase tracking-wider font-semibold text-notch-dim">
              Output
            </div>
            <div className="flex flex-col gap-1 overflow-y-auto thin-scrollbar">
              {data.outputs.map((out) => (
                <button
                  key={out.id}
                  type="button"
                  onClick={() => demoActions.setOutputDevice(out.id)}
                  className={`h-8 px-2.5 rounded-notch-input flex items-center gap-2 text-notch-base text-left transition-colors ${
                    out.active
                      ? "bg-win-accent/20 text-notch-text"
                      : "bg-notch-fg/5 hover:bg-notch-fg/10"
                  }`}
                >
                  <VolumeIcon
                    level={100}
                    className={`size-3.5 ${
                      out.active ? "text-win-accent" : "text-notch-dim"
                    }`}
                  />
                  <span className="flex-1 truncate font-medium">
                    {out.name}
                  </span>
                  {out.active && <Check className="size-3.5 text-win-accent" />}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 min-h-0">
            <div className="text-notch-2xs uppercase tracking-wider font-semibold text-notch-dim">
              Input
            </div>
            <div className="flex flex-col gap-1 overflow-y-auto thin-scrollbar">
              {data.inputs.map((inp) => (
                <button
                  key={inp.id}
                  type="button"
                  onClick={() => demoActions.setInputDevice(inp.id)}
                  className={`h-8 px-2.5 rounded-notch-input flex items-center gap-2 text-notch-base text-left transition-colors ${
                    inp.active
                      ? "bg-win-accent/20 text-notch-text"
                      : "bg-notch-fg/5 hover:bg-notch-fg/10"
                  }`}
                >
                  <Mic
                    className={`size-3.5 ${
                      inp.active ? "text-win-accent" : "text-notch-dim"
                    }`}
                  />
                  <span className="flex-1 truncate font-medium">
                    {inp.name}
                  </span>
                  {inp.active && <Check className="size-3.5 text-win-accent" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const tiles: Array<{
    id: string;
    label: string;
    on: boolean;
    warn?: boolean;
    icon: React.ReactNode;
    onClick: () => void;
    onMore?: () => void;
  }> = [
    {
      id: "wifi",
      label: data.radios.wifi ? "Studio 5G" : "Wi-Fi",
      on: data.radios.wifi,
      icon: <Wifi className="size-4" />,
      onClick: () => demoActions.toggleRadio("wifi"),
      onMore: () => onOpenTab("bluetooth"),
    },
    {
      id: "bt",
      label: "Bluetooth",
      on: data.radios.bluetooth,
      icon: <Bluetooth className="size-4" />,
      onClick: () => demoActions.toggleRadio("bluetooth"),
      onMore: () => onOpenTab("bluetooth"),
    },
    {
      id: "airplane",
      label: "Airplane",
      on: data.radios.airplane,
      warn: true,
      icon: <Plane className="size-4" />,
      onClick: () => demoActions.toggleRadio("airplane"),
    },
    {
      id: "keepAwake",
      label: "Keep awake",
      on: data.keepAwake,
      icon: <Coffee className="size-4" />,
      onClick: () => demoActions.toggleKeepAwake(),
    },
    {
      id: "dark",
      label: "Dark mode",
      on: data.darkTheme,
      icon: <Moon className="size-4" />,
      onClick: () => demoActions.toggleDarkTheme(),
    },
    {
      id: "mic",
      label: data.mic.muted ? "Mic muted" : "Microphone",
      on: data.mic.muted,
      warn: true,
      icon: data.mic.muted ? (
        <MicOff className="size-4" />
      ) : (
        <Mic className="size-4" />
      ),
      onClick: () => demoActions.toggleMic(),
    },
    {
      id: "eyeBreaks",
      label: "Eye breaks",
      on: settings.healthEyeBreaks,
      icon: <Eye className="size-4" />,
      onClick: () =>
        updateSettings({ healthEyeBreaks: !settings.healthEyeBreaks }),
    },
    {
      id: "screenshot",
      label: "Screenshot",
      on: false,
      icon: <Camera className="size-4" />,
      onClick: () =>
        demoActions.showToast("Snipping Tool", "Capture shortcut triggered", "#4cc2ff"),
    },
    {
      id: "dnd",
      label: "Focus / DND",
      on: data.dnd,
      icon: <Moon className="size-4" />,
      onClick: () => demoActions.toggleDnd(),
    },
    {
      id: "lock",
      label: "Lock",
      on: false,
      icon: <Lock className="size-4" />,
      onClick: () =>
        demoActions.showToast("Session Lock", "Preview mode (not locked)", "#ff9f0a"),
    },
  ];

  return (
    <div className="h-full flex flex-col justify-between gap-2.5 pt-2">
      {/* Quick Toggle Tiles (Poni 1.7.0 2×5 grid) */}
      <div className="grid grid-cols-5 gap-2">
        {tiles.map((t) => (
          <div key={t.id} className="flex flex-col items-center gap-1 min-w-0">
            <div className="w-full h-[38px] rounded-notch-input overflow-hidden flex">
              <button
                type="button"
                onClick={t.onClick}
                className={`flex-1 h-full grid place-items-center transition active:scale-95 ${
                  t.on
                    ? t.warn
                      ? "bg-notch-red text-white"
                      : "bg-win-accent text-[#0b1a26]"
                    : "bg-notch-faint text-notch-text hover:bg-notch-fg/15"
                }`}
              >
                {t.icon}
              </button>
              {t.onMore && (
                <button
                  type="button"
                  onClick={t.onMore}
                  title={`Open ${t.label} panel`}
                  className={`w-[22px] h-full grid place-items-center border-l transition ${
                    t.on
                      ? "bg-win-accent text-[#0b1a26] border-[#0b1a26]/15 hover:brightness-95"
                      : "bg-notch-faint text-notch-dim border-notch-border hover:bg-notch-fg/15 hover:text-notch-text"
                  }`}
                >
                  <ChevronRight className="size-3" />
                </button>
              )}
            </div>
            <span className="text-notch-2xs opacity-85 truncate max-w-full">
              {t.label}
            </span>
          </div>
        ))}
      </div>

      {/* Brightness & Volume Sliders */}
      <div className="rounded-notch-panel bg-notch-card px-3 py-2.5 flex flex-col gap-2">
        <div className="flex items-center gap-2.5 h-9">
          <span className="size-7 rounded-notch-input grid place-items-center text-notch-text">
            <Sun className="size-4" />
          </span>
          <input
            type="range"
            aria-label="Brightness"
            min={MIN_BRIGHTNESS}
            max={MAX_PERCENT}
            value={data.brightness.level}
            onChange={(e) =>
              demoActions.setBrightness(Number(e.target.value), true)
            }
            className={CONTROL_SLIDER_CLS}
            style={{ "--slider-progress": `${brightnessProgress}%` } as CSSProperties}
          />
          <span className="w-8 text-right text-notch-xs text-notch-dim tabular-nums">
            {data.brightness.level}%
          </span>
        </div>

        <div className="flex items-center gap-2.5 h-9">
          <button
            type="button"
            onClick={() => demoActions.toggleMute(true)}
            title="Mute / Unmute"
            className={`size-7 rounded-notch-input grid place-items-center transition-colors ${
              data.volume.muted
                ? "bg-notch-red text-white"
                : "hover:bg-notch-faint"
            }`}
          >
            <VolumeIcon
              level={data.volume.level}
              muted={data.volume.muted}
              className="size-4"
            />
          </button>
          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={MAX_PERCENT}
            value={volumeLevel}
            onChange={(e) => demoActions.setVolume(Number(e.target.value), true)}
            className={CONTROL_SLIDER_CLS}
            style={{ "--slider-progress": `${volumeLevel}%` } as CSSProperties}
          />
          <span className="w-8 text-right text-notch-xs text-notch-dim tabular-nums">
            {data.volume.muted ? "Mute" : `${data.volume.level}%`}
          </span>
          <button
            type="button"
            onClick={() => setDevicesOpen(true)}
            className="h-7 px-2 rounded-notch-input bg-notch-faint hover:bg-notch-fg/15 flex items-center gap-1 text-notch-sm font-medium max-w-[124px]"
          >
            <span className="truncate">{data.volume.device}</span>
            <ChevronRight className="size-3 text-notch-dim flex-none" />
          </button>
        </div>
      </div>
    </div>
  );
}
