import { LyricsSourceSettings } from "../music/LyricsSourceSettings";
import { useEffect, useState, type ChangeEvent } from "react";
import {
  COMPACT_CLOCK_COLORS,
  COMPACT_CLOCK_STYLES,
  type CompactClockColor,
  type CompactClockStyle,
} from "../../design/compactClock";
import {
  COLOR_SWATCHES,
  DOCK_STYLE_OPTIONS,
  LOOK_PRESETS,
  WALLPAPER_SAMPLE_SWATCHES,
  getLookPreviewPaint,
  type ClockSize,
  type DockStyleKind,
  type LookKind,
} from "../../design/looks";
import { FOCUS_SOUNDS, normalizeFocusSound } from "../../audio/focusSound";
import { demoActions } from "../../demo/demoStore";
import { CompactClock } from "../../notch/CompactClock";
import { TAB_BY_ID } from "../../notch/tabs/registry";
import {
  catSkinClear,
  catSkinData,
  catSkinSave,
  onCatSkinChanged,
  type CatSkinSlot,
  type CatSkinUrls,
  type DisplayConfig,
  type MonitorInfo,
} from "../../platform/windowBridge";
import {
  cleanTimerPresets,
  resetSettings,
  updateSettings,
  useSettings,
  type BuddyLook,
  type BuddySide,
  type DashboardWidgetId,
  type IdleSlotKind,
  type NotchShadowMode,
} from "../../settings/store";
import type { NotchLayoutStyle, PositionMode } from "../../shell/geometry";
import type { SpecialPageId } from "../../shell/useNotchState";
import {
  Monitor,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  Timer,
  X,
} from "../../ui/icons";
import { Card, PillButton, ScrollArea, Segmented, ToggleSwitch } from "../../ui/primitives";

const CLOCK_PREVIEW_TIME = new Date(2026, 0, 15, 18, 24).getTime();
const CLOCK_STYLES = Object.keys(COMPACT_CLOCK_STYLES) as CompactClockStyle[];
const CLOCK_COLORS = Object.keys(COMPACT_CLOCK_COLORS) as CompactClockColor[];

function CompactClockSettings() {
  const { compactClockStyle, compactClockColor, clock24h, clockBold } = useSettings();
  const previewTime = new Date(CLOCK_PREVIEW_TIME).toLocaleTimeString([], {
    hour: clock24h ? "2-digit" : "numeric",
    minute: "2-digit",
    hour12: !clock24h,
  });
  return (
    <div className="flex flex-col gap-2 border-t border-notch-border pt-2">
      <div role="group" aria-label="Clock color" className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-notch-xs text-notch-dim">Clock color</span>
        <div className="flex flex-wrap gap-1">
          {CLOCK_COLORS.map((color) => {
            const swatch = COMPACT_CLOCK_COLORS[color];
            return (
              <button
                key={color}
                type="button"
                aria-pressed={color === compactClockColor}
                aria-label={swatch.label}
                title={swatch.label}
                onClick={() => updateSettings({ compactClockColor: color })}
                className="grid size-6 place-items-center rounded-full border border-transparent notch-focus-ring aria-pressed:border-notch-text"
              >
                <span className="size-3.5 rounded-full border border-black/15" style={{ background: swatch.color }} />
              </button>
            );
          })}
        </div>
      </div>
      <div role="group" aria-label="Clock style" className="grid grid-cols-[repeat(auto-fit,minmax(min(96px,100%),1fr))] gap-1.5">
        {CLOCK_STYLES.map((style) => (
          <button
            key={style}
            type="button"
            aria-pressed={style === compactClockStyle}
            onClick={() => updateSettings({ compactClockStyle: style })}
            className="grid min-w-0 justify-items-center gap-1 rounded-lg border border-transparent bg-notch-fg/5 px-1 py-1.5 hover:bg-notch-fg/10 notch-focus-ring aria-pressed:border-notch-accent"
          >
            <span aria-hidden="true" className="grid h-8 max-w-full place-items-center">
              <CompactClock
                style={style}
                color={compactClockColor}
                now={CLOCK_PREVIEW_TIME}
                h24={clock24h}
                time={previewTime}
                fontSize={11}
                bold={clockBold}
              />
            </span>
            <span className="text-notch-2xs font-medium">{COMPACT_CLOCK_STYLES[style].label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const DASHBOARD_WIDGET_OPTIONS: ReadonlyArray<{
  id: DashboardWidgetId;
  label: string;
}> = [
  { id: "weather", label: "Weather" },
  { id: "toggles", label: "Quick toggles" },
  { id: "launcher", label: "Apps" },
  { id: "nextevent", label: "Up next" },
  { id: "media", label: "Now playing" },
  { id: "todo", label: "Todo" },
  { id: "stats", label: "System" },
  { id: "clock", label: "Clock" },
  { id: "pomodoro", label: "Pomodoro" },
  { id: "health", label: "Health" },
  { id: "prayer", label: "Prayer" },
  { id: "world", label: "World clock" },
  { id: "dayprogress", label: "Day progress" },
  { id: "screentime", label: "Screen time" },
  { id: "quote", label: "Quote" },
];

type SettingsSection = "position" | "look" | "modules" | "pomodoro" | "display";

const IDLE_SLOT_OPTIONS: ReadonlyArray<{ id: IdleSlotKind; label: string }> = [
  { id: "off", label: "Off" },
  { id: "weather", label: "Weather" },
  { id: "date", label: "Date" },
  { id: "battery", label: "Battery" },
  { id: "time", label: "Time" },
  { id: "prayer", label: "Prayer" },
  { id: "event", label: "Event" },
  { id: "todo", label: "Todo" },
  { id: "temp", label: "Temp" },
  { id: "cpu", label: "CPU" },
  { id: "ram", label: "RAM" },
  { id: "disk", label: "Disk" },
  { id: "wifi", label: "Wi-Fi" },
  { id: "net", label: "Net" },
  { id: "netDown", label: "Net ↓" },
  { id: "netUp", label: "Net ↑" },
  { id: "world", label: "World" },
];

const BUDDY_PALETTES: Record<BuddyLook, ReadonlyArray<{ id: string; label: string }>> = {
  cat: [
    { id: "ginger", label: "Ginger" },
    { id: "black", label: "Black" },
    { id: "white", label: "White" },
    { id: "gray", label: "Gray" },
    { id: "calico", label: "Calico" },
  ],
  dog: [
    { id: "ginger", label: "Golden" },
    { id: "black", label: "Black & Tan" },
    { id: "white", label: "White" },
    { id: "gray", label: "Gray" },
    { id: "calico", label: "Spotted" },
  ],
  owl: [
    { id: "ginger", label: "Tawny" },
    { id: "black", label: "Dark" },
    { id: "white", label: "Snowy" },
    { id: "gray", label: "Gray" },
    { id: "calico", label: "Barn" },
  ],
  image: [],
};

const MAX_SKIN_FILE_BYTES = 8 * 1024 * 1024;
const SKIN_SLOTS: ReadonlyArray<{ id: CatSkinSlot; label: string; hint: string }> = [
  { id: "idle", label: "Normal", hint: "Required" },
  { id: "sleep", label: "Sleep", hint: "Optional" },
  { id: "talk", label: "Talk", hint: "Optional" },
];

interface QuickSettingsViewProps {
  initialSection: SettingsSection;
  monitors: MonitorInfo[];
  onRefreshMonitors: () => void;
  onUpdateDisplayConfig: (patch: Partial<DisplayConfig>) => void;
  onOpenSpecial: (page: SpecialPageId) => void;
  onCloseSettings: () => void;
  onCloseNotch?: () => void;
  holdOpen?: (id: string) => void;
  releaseHold?: (id: string) => void;
}

const LAYOUT_PRESETS: ReadonlyArray<{
  id: NotchLayoutStyle;
  label: string;
  desc: string;
}> = [
  {
    id: "classic",
    label: "Classic",
    desc: "Status bar di atas, halaman modul penuh, dan floating dock di bawah.",
  },
  {
    id: "bento",
    label: "Bento Rail",
    desc: "Sidebar ikon vertikal di kiri dengan grid kartu bento & widget ringkas.",
  },
];

function LayoutPreviewTile({
  preset,
  selected,
  onSelect,
}: {
  preset: (typeof LAYOUT_PRESETS)[number];
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex items-center gap-2.5 p-2 rounded-notch-panel border text-left transition-colors ${
        selected
          ? "border-notch-blue ring-1 ring-notch-blue/70 bg-notch-blue/10"
          : "border-notch-border bg-notch-faint hover:border-notch-fg/25"
      }`}
    >
      <svg
        viewBox="0 0 84 44"
        className="w-[74px] h-12 flex-none rounded-notch-control bg-[#0b0e14] border border-white/10"
        aria-hidden="true"
      >
        {preset.id === "classic" ? (
          <g>
            {/* Top status strip */}
            <rect x="6" y="4" width="16" height="2.5" rx="1.2" fill="rgba(255,255,255,0.4)" />
            <rect x="33" y="4" width="18" height="2.5" rx="1.2" fill="rgba(255,255,255,0.7)" />
            <rect x="66" y="4" width="12" height="2.5" rx="1.2" fill="rgba(255,255,255,0.4)" />
            {/* Main columns */}
            <rect x="6" y="9" width="38" height="21" rx="3.5" fill="rgba(255,255,255,0.12)" />
            <rect x="47" y="9" width="18" height="21" rx="3.5" fill="rgba(255,255,255,0.09)" />
            <rect x="68" y="9" width="10" height="21" rx="3.5" fill="rgba(255,255,255,0.09)" />
            {/* Floating bottom dock */}
            <rect x="10" y="34" width="42" height="6" rx="3" fill="rgba(10,132,255,0.35)" />
            <rect x="55" y="34" width="19" height="6" rx="3" fill="rgba(255,255,255,0.18)" />
          </g>
        ) : (
          <g>
            {/* Left vertical rail */}
            <rect x="5" y="4" width="8" height="36" rx="2.5" fill="rgba(255,255,255,0.07)" />
            <rect x="4.5" y="7" width="1.5" height="4.5" rx="0.75" fill="#0a84ff" />
            <circle cx="9" cy="9.2" r="2" fill="rgba(10,132,255,0.65)" />
            <circle cx="9" cy="15.5" r="1.5" fill="rgba(255,255,255,0.35)" />
            <circle cx="9" cy="21.5" r="1.5" fill="rgba(255,255,255,0.35)" />
            <circle cx="9" cy="27.5" r="1.5" fill="rgba(255,255,255,0.35)" />
            <circle cx="9" cy="33.5" r="1.5" fill="rgba(255,255,255,0.35)" />
            {/* Top bento row */}
            <rect x="16" y="4" width="26" height="20" rx="3.5" fill="rgba(255,255,255,0.13)" />
            <rect x="44" y="4" width="17" height="20" rx="3.5" fill="rgba(255,255,255,0.1)" />
            <rect x="63" y="4" width="7.5" height="9" rx="2" fill="rgba(10,132,255,0.35)" />
            <rect x="72" y="4" width="7.5" height="9" rx="2" fill="rgba(10,132,255,0.35)" />
            <rect x="63" y="15" width="7.5" height="9" rx="2" fill="rgba(255,255,255,0.1)" />
            <rect x="72" y="15" width="7.5" height="9" rx="2" fill="rgba(10,132,255,0.35)" />
            {/* Bottom bento row */}
            <rect x="16" y="26" width="26" height="14" rx="3.5" fill="rgba(255,255,255,0.1)" />
            <rect x="44" y="26" width="11" height="14" rx="3" fill="rgba(255,255,255,0.1)" />
            <rect x="56.5" y="26" width="11" height="14" rx="3" fill="rgba(255,255,255,0.1)" />
            <rect x="69" y="26" width="10.5" height="14" rx="3" fill="rgba(255,255,255,0.1)" />
          </g>
        )}
      </svg>
      <div className="min-w-0 flex-1">
        <div className="text-notch-sm font-bold text-notch-text flex items-center gap-1.5">
          <span>{preset.label}</span>
          {selected && (
            <span className="px-1.5 py-px rounded-full bg-notch-blue text-white text-notch-micro font-bold">
              Active
            </span>
          )}
        </div>
        <div className="text-notch-2xs text-notch-dim leading-snug mt-0.5 line-clamp-2">
          {preset.desc}
        </div>
      </div>
    </button>
  );
}

const NOTCH_PIC_PATH =
  "M16,0 A4 4 0 0 1 20,4 L20,9 A6 6 0 0 0 26,15 L62,15 A6 6 0 0 0 68,9 L68,4 A4 4 0 0 1 72,0 Z";
const NOTCH_EDGE_PATH =
  "M20,0 L20,9 A6 6 0 0 0 26,15 L62,15 A6 6 0 0 0 68,9 L68,0";

function LookPreviewTile({
  preset,
  selected,
  dockStyle,
  notchColor,
  wallpaperColor,
  onSelect,
  onHover,
}: {
  preset: (typeof LOOK_PRESETS)[number];
  selected: boolean;
  dockStyle: DockStyleKind;
  notchColor: string;
  wallpaperColor: string;
  onSelect: () => void;
  onHover: (desc: string | null) => void;
}) {
  const paint = getLookPreviewPaint(preset.id, {
    dockStyle,
    notchColor,
    wallpaperColor,
  });
  const clipId = `lk-clip-${preset.id}`;
  const blurId = `lk-blur-${preset.id}`;
  const timeFill = paint.dark ? "#1d1d1f" : "#ffffff";

  return (
    <button
      type="button"
      onClick={onSelect}
      onMouseEnter={() => onHover(preset.desc)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(preset.desc)}
      onBlur={() => onHover(null)}
      title={preset.desc}
      className={`group flex flex-col items-center gap-1.5 p-1.5 rounded-notch-panel border transition-colors text-center ${
        selected
          ? "border-notch-blue ring-1 ring-notch-blue/70 bg-notch-blue/10"
          : "border-notch-border bg-notch-faint hover:border-notch-fg/25"
      }`}
    >
      <svg
        viewBox="0 0 88 42"
        className="w-full h-auto rounded-notch-micro overflow-hidden shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={NOTCH_PIC_PATH} />
          </clipPath>
          {paint.blur && (
            <filter id={blurId} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.6" />
            </filter>
          )}
        </defs>

        <rect x="0" y="0" width="88" height="42" rx="4" fill="#2f6fd6" />
        <circle cx="69" cy="10" r="10.5" fill="#f0a030" />
        <circle cx="15" cy="40" r="16" fill="#9b4dca" />

        {paint.blur && (
          <g clipPath={`url(#${clipId})`} filter={`url(#${blurId})`}>
            <rect x="0" y="0" width="88" height="42" fill="#2f6fd6" />
            <circle cx="69" cy="10" r="10.5" fill="#f0a030" />
            <circle cx="15" cy="40" r="16" fill="#9b4dca" />
          </g>
        )}

        <path d={NOTCH_PIC_PATH} fill={paint.fill} />
        {paint.edge && (
          <path
            d={NOTCH_EDGE_PATH}
            fill="none"
            stroke={paint.edge}
            strokeWidth="0.95"
          />
        )}

        <text
          x="44"
          y="10.1"
          textAnchor="middle"
          fill={timeFill}
          fontSize="6.1"
          fontWeight="600"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          10:59 PM
        </text>

        {preset.id === "dock" && (
          <g>
            <rect
              x="26"
              y="30.5"
              width="36"
              height="7.5"
              rx="3.75"
              fill="rgba(12,12,16,0.9)"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="0.55"
            />
            <rect x="33.5" y="32.4" width="4" height="3.8" rx="1" fill="#ff9f0a" />
            <rect x="42" y="32.4" width="4" height="3.8" rx="1" fill="#30d158" />
            <rect x="50.5" y="32.4" width="4" height="3.8" rx="1" fill="#0a84ff" />
          </g>
        )}
      </svg>
      <span className="text-notch-2xs leading-[1.2] font-medium text-notch-text">
        {preset.label}
      </span>
    </button>
  );
}

export function QuickSettingsView({
  initialSection,
  monitors,
  onRefreshMonitors,
  onUpdateDisplayConfig,
  onOpenSpecial,
  onCloseSettings,
  onCloseNotch,
  holdOpen,
  releaseHold,
}: QuickSettingsViewProps) {
  const settings = useSettings();
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [skinUrls, setSkinUrls] = useState<CatSkinUrls>({
    idle: null,
    sleep: null,
    talk: null,
  });
  const [skinStatus, setSkinStatus] = useState<string | null>(null);
  const [skinBusySlot, setSkinBusySlot] = useState<CatSkinSlot | null>(null);

  useEffect(() => {
    let active = true;
    void catSkinData()
      .then((b) => {
        if (active) setSkinUrls(b.urls);
      })
      .catch(() => {});

    let unlisten: (() => void) | null = null;
    void onCatSkinChanged((b) => {
      if (active) setSkinUrls(b.urls);
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const handleSkinPick = async (
    slot: CatSkinSlot,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    releaseHold?.("buddy-skin-pick");
    if (!file) return;

    if (file.size > MAX_SKIN_FILE_BYTES) {
      setSkinStatus("Image must be 8 MB or smaller.");
      return;
    }

    setSkinBusySlot(slot);
    setSkinStatus(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("Could not read image file."));
        reader.onerror = () => reject(new Error("Could not read image file."));
        reader.readAsDataURL(file);
      });
      const bundle = await catSkinSave(slot, dataUrl);
      setSkinUrls(bundle.urls);
      updateSettings({ catLook: "image", catSkin: bundle.meta });
    } catch (err) {
      setSkinStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setSkinBusySlot(null);
    }
  };

  const handleSkinClear = async (slot: CatSkinSlot) => {
    setSkinBusySlot(slot);
    setSkinStatus(null);
    try {
      const bundle = await catSkinClear(slot);
      setSkinUrls(bundle.urls);
      updateSettings({ catSkin: bundle.meta });
    } catch (err) {
      setSkinStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setSkinBusySlot(null);
    }
  };
  const [autoCollapsePreview, setAutoCollapsePreview] = useState(true);
  const [lookTip, setLookTip] = useState<string | null>(null);
  const [presetInput, setPresetInput] = useState("");

  const runPreviewScenario = (scenario: string) => {
    if (!scenario) return;
    let shouldClose = autoCollapsePreview;

    switch (scenario) {
      case "notification":
        demoActions.triggerDemoNotif(
          "Calendar",
          "A little reminder",
          "Your design review starts in 10 minutes.",
        );
        break;
      case "todo-alert":
        demoActions.triggerTodoAlertDemo();
        break;
      case "volume":
        demoActions.setVolume(68, true);
        break;
      case "brightness":
        demoActions.setBrightness(85, true);
        break;
      case "charging":
        demoActions.triggerChargingToggle();
        break;
      case "battery-low":
        demoActions.triggerBatteryLow();
        break;
      case "music":
        demoActions.toggleMediaActive();
        break;
      case "karaoke":
        demoActions.startKaraokeDemo();
        break;
      case "pomodoro":
        demoActions.startPomodoroDemo();
        break;
      case "timer":
        demoActions.startTimerDemo();
        break;
      case "lock":
        demoActions.toggleLockKey("caps");
        break;
      case "lang":
        demoActions.cycleInputLang();
        break;
      case "airplane":
        demoActions.toggleRadio("airplane");
        break;
      case "mic":
        demoActions.toggleMic();
        break;
      case "toast":
        demoActions.showToast("Tonznook Preview", "Header & Closed HUD alert", "#0a84ff");
        break;
      case "snap":
        shouldClose = false;
        onOpenSpecial("snap");
        break;
      case "drop":
        shouldClose = false;
        onOpenSpecial("drop");
        break;
      case "claude":
        demoActions.triggerClaudeRequest();
        break;
      case "idle":
        demoActions.triggerIdleClockDemo();
        break;
    }

    if (shouldClose && onCloseNotch) {
      onCloseNotch();
    }
  };

  const cycleBuddy = () => {
    const order: BuddyLook[] = ["cat", "dog", "owl", "image"];
    const next = order[(order.indexOf(settings.catLook) + 1) % order.length];
    updateSettings({
      catEnabled: true,
      catLook: next,
      catColor: next === "image" ? settings.catColor : BUDDY_PALETTES[next][0].id,
    });
    demoActions.triggerCheerBuddy();
  };

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  return (
    <div className="h-full flex flex-col gap-2.5 pt-2">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 flex-none">
        <div className="flex items-center gap-2">
          <Settings className="size-3.5 text-notch-dim" />
          <span className="text-base font-bold">Quick Settings</span>
        </div>

        <Segmented<SettingsSection>
          value={section}
          onChange={setSection}
          options={[
            { id: "position", label: "Position" },
            { id: "look", label: "Look" },
            { id: "modules", label: "Tabs & Buddy" },
            { id: "pomodoro", label: "Pomodoro" },
            { id: "display", label: "Display" },
          ]}
        />

        <button
          type="button"
          onClick={onCloseSettings}
          title="Back to tab"
          className="size-6 rounded-full bg-notch-faint hover:bg-notch-fg/15 grid place-items-center text-notch-dim hover:text-notch-text"
        >
          <X className="size-3.5" />
        </button>
      </div>

      {/* Category Body */}
      <ScrollArea className="flex-1 min-h-0 pr-1">
        {section === "position" && (
          <div className="grid grid-cols-2 gap-3 pb-1">
            <Card padding="sm" radius="panel" className="flex flex-col gap-2.5">
              <div className="notch-eyebrow">
                Position Mode
              </div>
              <Segmented<PositionMode>
                value={settings.positionMode}
                onChange={(positionMode) => updateSettings({ positionMode })}
                options={[
                  { id: "anchored", label: "Anchored" },
                  { id: "floating", label: "Floating" },
                  { id: "line", label: "Line" },
                ]}
              />

              <label className="flex flex-col gap-1 text-notch-xs">
                <span className="flex justify-between text-notch-dim">
                  <span>Floating Top Gap</span>
                  <span className="tabular-nums text-notch-text">
                    {settings.notchTopGap}px
                  </span>
                </span>
                <input
                  type="range"
                  min={4}
                  max={20}
                  step={1}
                  disabled={settings.positionMode !== "floating"}
                  value={settings.notchTopGap}
                  onChange={(e) =>
                    updateSettings({ notchTopGap: Number(e.target.value) })
                  }
                  className="accent-notch-blue disabled:opacity-40"
                />
              </label>

              <label className="flex flex-col gap-1 text-notch-xs">
                <span className="flex justify-between text-notch-dim">
                  <span>Closed Width</span>
                  <span className="tabular-nums text-notch-text">
                    {settings.notchWidth}px
                  </span>
                </span>
                <input
                  type="range"
                  min={150}
                  max={300}
                  step={4}
                  value={settings.notchWidth}
                  onChange={(e) =>
                    updateSettings({ notchWidth: Number(e.target.value) })
                  }
                  className="accent-notch-blue"
                />
              </label>

              <label className="flex flex-col gap-1 text-notch-xs">
                <span className="flex justify-between text-notch-dim">
                  <span>Corner Curve</span>
                  <span className="tabular-nums text-notch-text">
                    {settings.notchCurve > 0 ? `${settings.notchCurve}px` : "Auto"}
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={28}
                  step={2}
                  disabled={settings.positionMode === "floating"}
                  value={settings.notchCurve}
                  onChange={(e) =>
                    updateSettings({ notchCurve: Number(e.target.value) })
                  }
                  className="accent-notch-blue disabled:opacity-40"
                />
              </label>
            </Card>

            <Card padding="sm" radius="panel" className="flex flex-col gap-2">
              <div className="notch-eyebrow">
                Interaction & Hover
              </div>
              <ToggleSwitch
                label="Open on hover"
                hint="Expand automatically after dwell"
                checked={settings.openOnHover}
                onChange={(openOnHover) => updateSettings({ openOnHover })}
              />
              <ToggleSwitch
                label="Hover media controls"
                hint="Show play/next on peek when open-on-hover off"
                checked={settings.hoverMediaControls}
                onChange={(hoverMediaControls) =>
                  updateSettings({ hoverMediaControls })
                }
              />
              <div className="flex flex-col gap-1">
                <span className="text-notch-xs font-medium">Open drop shadow</span>
                <Segmented<NotchShadowMode>
                  value={settings.notchShadow}
                  onChange={(notchShadow) => updateSettings({ notchShadow })}
                  options={[
                    { id: "always", label: "Always" },
                    { id: "opening", label: "Opening" },
                    { id: "off", label: "Off" },
                  ]}
                />
              </div>
              <ToggleSwitch
                label="Live activities"
                hint="Music, timers, calendar & alerts in closed bar"
                checked={settings.liveActivity}
                onChange={(liveActivity) => updateSettings({ liveActivity })}
              />
              <ToggleSwitch
                label="Tab slide animation"
                checked={settings.fxTabSlide}
                onChange={(fxTabSlide) => updateSettings({ fxTabSlide })}
              />
              <ToggleSwitch
                label="Stacked notifications"
                hint="3-card deck & swipe to dismiss"
                checked={settings.fxNotifStack}
                onChange={(fxNotifStack) => updateSettings({ fxNotifStack })}
              />
              <ToggleSwitch
                label="Outline glow"
                checked={settings.fxGlow}
                onChange={(fxGlow) => updateSettings({ fxGlow })}
              />
              <ToggleSwitch
                label="Outline timer progress"
                checked={settings.fxTimerLine}
                onChange={(fxTimerLine) => updateSettings({ fxTimerLine })}
              />
              <ToggleSwitch
                label="Bounce on events"
                hint="Small spring animation for new activity"
                checked={settings.haptics}
                onChange={(haptics) => updateSettings({ haptics })}
              />
              <ToggleSwitch
                label="Celebrate a done day"
                hint="Confetti & buddy cheer on today's last task"
                checked={settings.fxCelebrate}
                onChange={(fxCelebrate) => updateSettings({ fxCelebrate })}
              />
            </Card>
          </div>
        )}

        {section === "look" && (
          <div className="grid grid-cols-2 gap-3 pb-1">
            <div className="col-span-2 rounded-notch-panel bg-notch-card p-2.5 flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-notch-xs font-bold tracking-wide text-notch-text">
                  Notch Layout
                </div>
                <div className="text-notch-caption text-notch-dim truncate">
                  Choose expanded notch layout; surface look &amp; theme follow your Look preset.
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {LAYOUT_PRESETS.map((preset) => (
                  <LayoutPreviewTile
                    key={preset.id}
                    preset={preset}
                    selected={settings.notchLayout === preset.id}
                    onSelect={() => updateSettings({ notchLayout: preset.id })}
                  />
                ))}
              </div>
            </div>

            <div className="col-span-2 rounded-notch-panel bg-notch-card p-2.5 flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-notch-xs font-bold tracking-wide text-notch-text">
                  Look
                </div>
                <div className="text-notch-caption text-notch-dim truncate">
                  {lookTip ?? "For the closed and the open notch. Point at one to read more about it."}
                </div>
              </div>

              <div className="grid grid-cols-6 gap-1.5">
                {LOOK_PRESETS.map((preset) => (
                  <LookPreviewTile
                    key={preset.id}
                    preset={preset}
                    selected={settings.notchLook === preset.id}
                    dockStyle={settings.dockStyle}
                    notchColor={settings.notchColor}
                    wallpaperColor={settings.wallpaperColor}
                    onSelect={() =>
                      updateSettings({ notchLook: preset.id as LookKind })
                    }
                    onHover={setLookTip}
                  />
                ))}
              </div>

              {settings.notchLook === "color" && (
                <div className="flex items-center gap-1.5 pt-1 border-t border-notch-fg/8">
                  <span className="text-notch-caption text-notch-dim mr-1">
                    Color
                  </span>
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateSettings({ notchColor: hex })}
                      title={hex}
                      className={`size-5 rounded-full border-2 transition-transform ${
                        settings.notchColor.toLowerCase() === hex
                          ? "scale-110 border-notch-blue"
                          : "border-white/25"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={settings.notchColor}
                    onChange={(e) =>
                      updateSettings({ notchColor: e.target.value })
                    }
                    className="w-6 h-5 rounded bg-transparent cursor-pointer ml-auto"
                    title="Custom color"
                  />
                </div>
              )}

              {settings.notchLook === "wallpaper" && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-notch-fg/8">
                  <span className="text-notch-caption text-notch-dim mr-1">
                    Wallpaper tint
                  </span>
                  {WALLPAPER_SAMPLE_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateSettings({ wallpaperColor: hex })}
                      title={`Sample wallpaper ${hex}`}
                      className={`size-5 rounded-full border-2 transition-transform ${
                        settings.wallpaperColor.toLowerCase() === hex
                          ? "scale-110 border-notch-blue"
                          : "border-white/25"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={settings.wallpaperColor}
                    onChange={(e) =>
                      updateSettings({ wallpaperColor: e.target.value })
                    }
                    className="w-6 h-5 rounded bg-transparent cursor-pointer"
                    title="Simulate desktop wallpaper color"
                  />
                  <span className="text-notch-2xs text-notch-dim ml-auto">
                    Desktop auto-sampling pending Rust adapter
                  </span>
                </div>
              )}

              {settings.notchLook === "dock" && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-notch-fg/8">
                  <span className="text-notch-caption text-notch-dim mr-1">
                    Dock style
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {DOCK_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSettings({ dockStyle: opt.id })}
                        className={`h-7 px-2 rounded-notch-control text-notch-caption font-medium border transition-colors ${
                          settings.dockStyle === opt.id
                            ? "bg-notch-blue text-white border-notch-blue"
                            : "bg-notch-faint text-notch-text border-transparent hover:bg-notch-fg/15"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-notch-panel bg-notch-card p-2.5 flex flex-col gap-2">
              <div className="notch-eyebrow">
                Surface Effects
              </div>

              <ToggleSwitch
                label="Warm night tint"
                checked={settings.warmNight}
                onChange={(warmNight) => updateSettings({ warmNight })}
              />
              <ToggleSwitch
                label="Album cover glow"
                checked={settings.colorGlow}
                onChange={(colorGlow) => updateSettings({ colorGlow })}
              />
              <ToggleSwitch
                label="Music progress bar"
                hint="Thin timeline along closed notch edge"
                checked={settings.musicProgress}
                onChange={(musicProgress) => updateSettings({ musicProgress })}
              />
            </div>

            <div className="rounded-notch-panel bg-notch-card p-2.5 flex flex-col gap-2">
              <div className="notch-eyebrow">
                Clock & Closed Slots
              </div>
              <div className="flex items-center justify-between gap-2">
                <Segmented<ClockSize>
                  value={settings.clockSize}
                  onChange={(clockSize) => updateSettings({ clockSize })}
                  options={[
                    { id: "small", label: "S" },
                    { id: "normal", label: "M" },
                    { id: "large", label: "L" },
                    { id: "xlarge", label: "XL" },
                  ]}
                />
                <ToggleSwitch
                  label="24h"
                  checked={settings.clock24h}
                  onChange={(clock24h) => updateSettings({ clock24h })}
                />
                <ToggleSwitch
                  label="Bold"
                  checked={settings.clockBold}
                  onChange={(clockBold) => updateSettings({ clockBold })}
                />
              </div>
              <ToggleSwitch
                label="Header clock"
                hint="Show live time in the open notch header"
                checked={settings.headerClock}
                onChange={(headerClock) => updateSettings({ headerClock })}
              />

              <label className="flex items-center justify-between gap-2 text-notch-xs">
                <span className="text-notch-dim">Compact center</span>
                <select
                  value={settings.compactMiddle}
                  onChange={(e) =>
                    updateSettings({ compactMiddle: e.target.value === "face" ? "face" : "time" })
                  }
                  className="bg-notch-fg/10 rounded-notch-control px-2 py-1 outline-none"
                >
                  <option value="face" className="text-black">Face</option>
                  <option value="time" className="text-black">Time</option>
                </select>
              </label>
              {settings.compactMiddle === "time" && <CompactClockSettings />}
              <div className="grid grid-cols-2 gap-2 pt-0.5 text-notch-xs">
                <label className="flex flex-col gap-1">
                  <span className="text-notch-dim">Left Slot</span>
                  <select
                    value={settings.idleLeft}
                    onChange={(e) =>
                      updateSettings({
                        idleLeft: e.target.value as IdleSlotKind,
                      })
                    }
                    className="bg-notch-fg/10 rounded-notch-control px-2 py-1 text-notch-xs outline-none"
                  >
                    {IDLE_SLOT_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id} className="text-black">
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-notch-dim">Right Slot</span>
                  <select
                    value={settings.idleRight}
                    onChange={(e) =>
                      updateSettings({
                        idleRight: e.target.value as IdleSlotKind,
                      })
                    }
                    className="bg-notch-fg/10 rounded-notch-control px-2 py-1 text-notch-xs outline-none"
                  >
                    {IDLE_SLOT_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id} className="text-black">
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </div>
        )}

        {section === "modules" && (
          <div className="grid grid-cols-2 gap-3 pb-1">
            <div className="rounded-notch-panel bg-notch-card p-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="notch-eyebrow inline-flex items-center gap-1">
                  <Sparkles className="size-3 text-notch-orange" /> 3D Buddy
                </span>
                <ToggleSwitch
                  checked={settings.catEnabled}
                  onChange={(catEnabled) => updateSettings({ catEnabled })}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Segmented<BuddyLook>
                  value={settings.catLook}
                  onChange={(catLook) =>
                    updateSettings({
                      catLook,
                      catColor:
                        catLook === "image"
                          ? settings.catColor
                          : BUDDY_PALETTES[catLook][0].id,
                    })
                  }
                  options={[
                    { id: "cat", label: "Cat" },
                    { id: "dog", label: "Dog" },
                    { id: "owl", label: "Owl" },
                    { id: "image", label: "Image" },
                  ]}
                />
                <Segmented<BuddySide>
                  value={settings.catSide}
                  onChange={(catSide) => updateSettings({ catSide })}
                  options={[
                    { id: "left", label: "Left" },
                    { id: "center", label: "Center" },
                    { id: "right", label: "Right" },
                    { id: "free", label: "Free" },
                  ]}
                />
              </div>

              {settings.catSide === "free" && (
                <div className="text-notch-2xs text-notch-blue/90 px-0.5">
                  Drag Buddy anywhere on screen.
                  {settings.catHideWhenOpen
                    ? " Hidden while notch is open (Hide open is on)."
                    : " Bubble stays clear of screen edges."}
                </div>
              )}

              {settings.catLook === "image" ? (
                <div className="flex flex-col gap-1.5 pt-0.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    {SKIN_SLOTS.map((slot) => {
                      const src = skinUrls[slot.id];
                      const busy = skinBusySlot === slot.id;
                      return (
                        <div
                          key={slot.id}
                          className="rounded-notch-input bg-notch-faint border border-white/10 p-1.5 flex flex-col items-center gap-1"
                        >
                          <div className="size-9 rounded-notch-control bg-black/25 grid place-items-center overflow-hidden">
                            {src ? (
                              <img
                                src={src}
                                alt={`${slot.label} skin`}
                                className="size-full object-contain"
                              />
                            ) : (
                              <span className="text-notch-micro text-notch-dim">
                                {slot.hint}
                              </span>
                            )}
                          </div>
                          <span className="text-notch-2xs font-semibold">
                            {slot.label}
                          </span>
                          <div className="flex items-center gap-1">
                            <label
                              onMouseDown={() => {
                                holdOpen?.("buddy-skin-pick");
                                if (typeof window !== "undefined") {
                                  window.addEventListener(
                                    "focus",
                                    () => {
                                      window.setTimeout(
                                        () => releaseHold?.("buddy-skin-pick"),
                                        250,
                                      );
                                    },
                                    { once: true },
                                  );
                                }
                              }}
                              className={`px-1.5 py-0.5 rounded-notch-micro bg-notch-blue/20 hover:bg-notch-blue/35 text-notch-blue text-notch-micro font-semibold cursor-pointer ${
                                busy ? "opacity-50 pointer-events-none" : ""
                              }`}
                            >
                              {src ? "Swap" : "Pick"}
                              <input
                                type="file"
                                accept="image/png,image/gif,image/webp,image/jpeg"
                                className="hidden"
                                onChange={(e) => void handleSkinPick(slot.id, e)}
                              />
                            </label>
                            {src && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleSkinClear(slot.id)}
                                className="px-1.5 py-0.5 rounded-notch-micro bg-notch-faint hover:bg-notch-red/25 text-notch-micro text-notch-dim hover:text-notch-red"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="text-notch-2xs text-notch-dim">
                    PNG, GIF, WebP or JPEG up to 8 MB.{!skinUrls.idle ? " Using 3D buddy until Normal picture is set." : ""}
                  </div>
                  {skinStatus && (
                    <div className="text-notch-2xs text-notch-red font-semibold">
                      {skinStatus}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {BUDDY_PALETTES[settings.catLook].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => updateSettings({ catColor: p.id })}
                      className={`px-2 py-0.5 rounded-full text-notch-caption font-semibold ${
                        settings.catColor === p.id
                          ? "bg-notch-blue text-white"
                          : "bg-notch-faint text-notch-dim hover:text-notch-text"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}

              <label className="flex items-center justify-between gap-2 text-notch-xs">
                <span className="text-notch-dim">Size ({settings.catSize}px)</span>
                <input
                  type="range"
                  min={48}
                  max={112}
                  step={4}
                  value={settings.catSize}
                  onChange={(e) =>
                    updateSettings({ catSize: Number(e.target.value) })
                  }
                  className="accent-notch-blue w-28"
                />
              </label>

              <label className="flex items-center justify-between gap-2 text-notch-xs">
                <span className="text-notch-dim">Opacity ({settings.catOpacity}%)</span>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={settings.catOpacity}
                  onChange={(e) =>
                    updateSettings({ catOpacity: Number(e.target.value) })
                  }
                  className="accent-notch-blue w-28"
                />
              </label>

              <div className="grid grid-cols-3 gap-1.5 pt-0.5 text-notch-caption">
                <label className="flex items-center justify-between gap-1 rounded-notch-input bg-notch-faint px-2 py-1">
                  <span className="text-notch-dim truncate">Doze</span>
                  <ToggleSwitch
                    checked={settings.catSleep}
                    onChange={(catSleep) => updateSettings({ catSleep })}
                  />
                </label>
                <label className="flex items-center justify-between gap-1 rounded-notch-input bg-notch-faint px-2 py-1">
                  <span className="text-notch-dim truncate">Hide open</span>
                  <ToggleSwitch
                    checked={settings.catHideWhenOpen}
                    onChange={(catHideWhenOpen) => updateSettings({ catHideWhenOpen })}
                  />
                </label>
                <label className="flex items-center justify-between gap-1 rounded-notch-input bg-notch-faint px-2 py-1">
                  <span className="text-notch-dim truncate">Bubble</span>
                  <ToggleSwitch
                    checked={settings.catChat}
                    onChange={(catChat) => updateSettings({ catChat })}
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="rounded-notch-panel bg-notch-card p-2.5 flex flex-col gap-1.5">
                <div className="notch-eyebrow">
                  Enabled Tabs ({settings.modules.filter((m) => m.on).length}/23)
                </div>
                <div className="flex flex-wrap gap-1 max-h-[88px] overflow-y-auto thin-scrollbar">
                  {settings.modules.map((mod) => {
                    const def = TAB_BY_ID[mod.id];
                    if (!def) return null;
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        disabled={mod.id === "home"}
                        onClick={() =>
                          updateSettings({
                            modules: settings.modules.map((m) =>
                              m.id === mod.id ? { ...m, on: !m.on } : m,
                            ),
                          })
                        }
                        className={`px-2 py-0.5 rounded-notch-control text-notch-caption font-semibold transition-colors ${
                          mod.on
                            ? "bg-notch-blue/20 text-notch-blue"
                            : "bg-notch-faint text-notch-dim opacity-60"
                        }`}
                      >
                        {def.shortTitle}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-notch-panel bg-notch-card p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="notch-eyebrow">
                    Lyrics &amp; Karaoke
                  </span>
                  <button
                    type="button"
                    onClick={() => demoActions.startKaraokeDemo()}
                    className="px-2 py-0.5 rounded-full bg-notch-yellow/20 hover:bg-notch-yellow/30 text-notch-yellow text-notch-2xs font-semibold"
                  >
                    Karaoke Demo
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <ToggleSwitch
                    label="Lyrics"
                    checked={settings.lyricsEnabled}
                    onChange={(lyricsEnabled) => updateSettings({ lyricsEnabled })}
                  />
                <ToggleSwitch
                  label="Lyrics pronunciation"
                  checked={settings.lyricsPronunciation}
                  onChange={(lyricsPronunciation) => updateSettings({ lyricsPronunciation })}
                />
                <div className="col-span-2"><LyricsSourceSettings /></div>
                  <ToggleSwitch
                    label="Karaoke"
                    checked={settings.fxKaraoke}
                    onChange={(fxKaraoke) => updateSettings({ fxKaraoke })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <Segmented<"inline" | "under">
                    value={settings.lyricsLayout}
                    onChange={(lyricsLayout) => updateSettings({ lyricsLayout })}
                    options={[
                      { id: "inline", label: "Inside" },
                      { id: "under", label: "Under" },
                    ]}
                  />
                  <Segmented<"widen" | "scroll">
                    value={settings.lyricsLongLines}
                    onChange={(lyricsLongLines) =>
                      updateSettings({ lyricsLongLines })
                    }
                    options={[
                      { id: "widen", label: "Widen" },
                      { id: "scroll", label: "Scroll" },
                    ]}
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex items-center justify-between gap-2 text-xs">
                    Lyrics timing (ms)
                    <input type="number" min={-5000} max={5000} step={100}
                      value={-settings.lyricsOffsetMs}
                      aria-label="Lyrics timing in milliseconds"
                      className="w-20 rounded bg-notch-faint px-2 py-1"
                      onChange={(event) => updateSettings({
                        lyricsOffsetMs: -Math.max(-5000, Math.min(5000, Number(event.target.value))),
                      })}
                    />
                  </label>
                  <Segmented<"small" | "normal" | "large">
                    value={settings.lyricsTextSize}
                    onChange={(lyricsTextSize) =>
                      updateSettings({ lyricsTextSize })
                    }
                    options={[
                      { id: "small", label: "S" },
                      { id: "normal", label: "M" },
                      { id: "large", label: "L" },
                    ]}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-notch-xs">
                  <ToggleSwitch
                    label="Bold"
                    checked={settings.lyricsBold}
                    onChange={(lyricsBold) => updateSettings({ lyricsBold })}
                  />
                  <label className="flex items-center gap-1.5 text-notch-dim">
                    <span>Art {settings.lyricsArtBg}%</span>
                    <input
                      type="range"
                      min={0}
                      max={80}
                      step={5}
                      value={settings.lyricsArtBg}
                      onChange={(e) =>
                        updateSettings({ lyricsArtBg: Number(e.target.value) })
                      }
                      className="accent-notch-blue w-16"
                    />
                  </label>
                </div>

                <div className="pt-2 border-t border-notch-fg/8 flex flex-col gap-1.5">
                  <div className="text-notch-2xs font-bold uppercase tracking-wider text-notch-dim">
                    Dashboard 4 Widget Slots
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {settings.dashboardWidgets.slice(0, 4).map((wId, idx) => (
                      <select
                        key={idx}
                        value={wId}
                        onChange={(e) => {
                          const next = [...settings.dashboardWidgets];
                          next[idx] = e.target.value as DashboardWidgetId;
                          updateSettings({ dashboardWidgets: next });
                        }}
                        className="h-6 px-1.5 rounded-notch-control bg-notch-faint text-notch-caption font-semibold outline-none"
                      >
                        {DASHBOARD_WIDGET_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id} className="text-black">
                            {idx + 1}. {opt.label}
                          </option>
                        ))}
                      </select>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-notch-fg/8 flex flex-col gap-1.5 text-notch-caption">
                  <div className="text-notch-2xs font-bold uppercase tracking-wider text-notch-dim">
                    Day Progress, Todo &amp; Weather
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex items-center justify-between gap-1 bg-notch-fg/5 rounded-notch-control px-2 py-1">
                      <span className="text-notch-dim">Wake</span>
                      <input
                        type="time"
                        value={settings.wakeTime}
                        onChange={(e) =>
                          updateSettings({ wakeTime: e.target.value || "07:00" })
                        }
                        className="bg-transparent font-semibold outline-none text-notch-caption"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-1 bg-notch-fg/5 rounded-notch-control px-2 py-1">
                      <span className="text-notch-dim">Bed</span>
                      <input
                        type="time"
                        value={settings.bedTime}
                        onChange={(e) =>
                          updateSettings({ bedTime: e.target.value || "23:00" })
                        }
                        className="bg-transparent font-semibold outline-none text-notch-caption"
                      />
                    </label>
                    <select
                      value={settings.todoLateMinutes}
                      onChange={(e) =>
                        updateSettings({ todoLateMinutes: Number(e.target.value) })
                      }
                      title="Auto-complete open tasks after deadline"
                      className="h-6 px-1.5 rounded-notch-control bg-notch-faint text-notch-caption font-semibold outline-none"
                    >
                      <option value={0} className="text-black">
                        Auto-done: Off
                      </option>
                      <option value={5} className="text-black">
                        Auto-done: 5m
                      </option>
                      <option value={15} className="text-black">
                        Auto-done: 15m
                      </option>
                      <option value={30} className="text-black">
                        Auto-done: 30m
                      </option>
                      <option value={60} className="text-black">
                        Auto-done: 1h
                      </option>
                    </select>
                    <Segmented<"celsius" | "fahrenheit">
                      value={settings.weatherUnit}
                      onChange={(weatherUnit) => updateSettings({ weatherUnit })}
                      options={[
                        { id: "celsius", label: "°C" },
                        { id: "fahrenheit", label: "°F" },
                      ]}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {section === "pomodoro" && (
          <div className="grid grid-cols-2 gap-3 pb-1">
            <div className="rounded-notch-panel bg-notch-card p-2.5 flex flex-col gap-2">
              <div className="notch-eyebrow flex items-center gap-1.5">
                <Timer className="size-3 text-pomo-coral" /> Pomodoro Cycles
              </div>

              <label className="flex flex-col gap-1 text-notch-xs">
                <span className="flex justify-between text-notch-dim">
                  <span>Focus</span>
                  <span className="tabular-nums text-notch-text">
                    {settings.pomoWork} min
                  </span>
                </span>
                <input
                  type="range"
                  min={5}
                  max={90}
                  step={5}
                  value={settings.pomoWork}
                  onChange={(e) =>
                    updateSettings({ pomoWork: Number(e.target.value) })
                  }
                  className="accent-pomo-coral"
                />
              </label>

              <label className="flex flex-col gap-1 text-notch-xs">
                <span className="flex justify-between text-notch-dim">
                  <span>Short break</span>
                  <span className="tabular-nums text-notch-text">
                    {settings.pomoShort} min
                  </span>
                </span>
                <input
                  type="range"
                  min={1}
                  max={30}
                  step={1}
                  value={settings.pomoShort}
                  onChange={(e) =>
                    updateSettings({ pomoShort: Number(e.target.value) })
                  }
                  className="accent-notch-green"
                />
              </label>

              <label className="flex flex-col gap-1 text-notch-xs">
                <span className="flex justify-between text-notch-dim">
                  <span>Long break</span>
                  <span className="tabular-nums text-notch-text">
                    {settings.pomoLong} min
                  </span>
                </span>
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={5}
                  value={settings.pomoLong}
                  onChange={(e) =>
                    updateSettings({ pomoLong: Number(e.target.value) })
                  }
                  className="accent-notch-cyan"
                />
              </label>

              <label className="flex flex-col gap-1 text-notch-xs">
                <span className="flex justify-between text-notch-dim">
                  <span>Focus sessions before a long break</span>
                  <span className="tabular-nums text-notch-text">
                    {settings.pomoCycles}
                  </span>
                </span>
                <input
                  type="range"
                  min={2}
                  max={8}
                  step={1}
                  value={settings.pomoCycles}
                  onChange={(e) =>
                    updateSettings({ pomoCycles: Number(e.target.value) })
                  }
                  className="accent-pomo-coral"
                />
              </label>

              <ToggleSwitch
                label="Start breaks automatically"
                checked={settings.pomoAutoBreak}
                onChange={(pomoAutoBreak) => updateSettings({ pomoAutoBreak })}
              />
              <ToggleSwitch
                label="Start focus automatically after a break"
                checked={settings.pomoAutoWork}
                onChange={(pomoAutoWork) => updateSettings({ pomoAutoWork })}
              />
              <ToggleSwitch
                label="Completion sound"
                hint="The Timer's too. Quiet while Do Not Disturb is on."
                checked={settings.pomoSound}
                onChange={(pomoSound) => updateSettings({ pomoSound })}
              />
            </div>

            <div className="flex flex-col gap-3">
              <div className="rounded-notch-panel bg-notch-card p-2.5 flex flex-col gap-2">
                <div className="notch-eyebrow">
                  Background Sound
                </div>
                <label className="flex flex-col gap-1 text-notch-xs">
                  <span className="text-notch-dim">
                    Sound while you focus
                  </span>
                  <select
                    value={normalizeFocusSound(settings.focusSound)}
                    onChange={(e) =>
                      updateSettings({ focusSound: e.target.value })
                    }
                    className="bg-notch-fg/10 rounded-notch-input px-2 py-1 text-notch-sm outline-none"
                  >
                    {FOCUS_SOUNDS.map((s) => (
                      <option key={s.id} value={s.id} className="text-black">
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-notch-xs">
                  <span className="flex justify-between text-notch-dim">
                    <span>Volume</span>
                    <span className="tabular-nums text-notch-text">
                      {settings.focusSoundVolume}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={settings.focusSoundVolume}
                    onChange={(e) =>
                      updateSettings({
                        focusSoundVolume: Number(e.target.value),
                      })
                    }
                    className="accent-pomo-coral"
                  />
                </label>

                <ToggleSwitch
                  label="Keep playing in breaks"
                  hint="Off: fades out when a break starts"
                  checked={settings.focusSoundBreaks}
                  onChange={(focusSoundBreaks) =>
                    updateSettings({ focusSoundBreaks })
                  }
                />
              </div>

              <div className="rounded-notch-panel bg-notch-card p-2.5 flex flex-col gap-2">
                <div className="notch-eyebrow">
                  Timer
                </div>
                {(() => {
                  const list = cleanTimerPresets(settings.timerPresets);
                  const full = list.length >= 8;
                  const addPreset = () => {
                    const v = Math.round(Number(presetInput));
                    if (!presetInput.trim() || !Number.isFinite(v)) return;
                    const clamped = Math.min(600, Math.max(1, v));
                    updateSettings({ timerPresets: [...list, clamped] });
                    setPresetInput("");
                  };
                  return (
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 text-notch-xs">
                        <span className="text-notch-dim">
                          Presets {full ? "(max 8)" : "(1–600 min)"}
                        </span>
                        {!full && (
                          <span className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              max={600}
                              step={1}
                              placeholder="45"
                              value={presetInput}
                              onChange={(e) => setPresetInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") addPreset();
                              }}
                              className="w-14 h-6 px-1.5 rounded-notch-control bg-notch-fg/10 text-notch-xs tabular-nums outline-none"
                            />
                            <button
                              type="button"
                              onClick={addPreset}
                              className="h-6 px-2 rounded-notch-control bg-notch-faint hover:bg-notch-fg/15 text-notch-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Plus className="size-3" /> Add
                            </button>
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {list.map((m) => (
                          <span
                            key={m}
                            className="inline-flex items-center gap-1 h-5 pl-2 pr-1 rounded-full bg-notch-fg/10 text-notch-caption font-semibold tabular-nums"
                          >
                            <span>{m} min</span>
                            <button
                              type="button"
                              title="Remove"
                              onClick={() =>
                                updateSettings({
                                  timerPresets: list.filter((x) => x !== m),
                                })
                              }
                              className="size-3.5 rounded-full hover:bg-notch-red/25 hover:text-notch-red grid place-items-center"
                            >
                              <X className="size-2.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                <ToggleSwitch
                  label="Remember the last duration"
                  hint="Off: wheel opens at the first preset"
                  checked={settings.timerRemember}
                  onChange={(timerRemember) =>
                    updateSettings({ timerRemember })
                  }
                />
                <ToggleSwitch
                  label="Start a break after the timer"
                  hint="Starts short break when Timer ends"
                  checked={settings.timerThenBreak}
                  onChange={(timerThenBreak) =>
                    updateSettings({ timerThenBreak })
                  }
                />
              </div>
            </div>
          </div>
        )}

        {section === "display" && (
          <div className="grid grid-cols-2 gap-3 pb-1">
            <div className="rounded-notch-panel bg-notch-card p-2.5 flex flex-col gap-2">
              <div className="notch-eyebrow flex items-center gap-1.5">
                <Monitor className="size-3" /> Display & Shell (Stage 1)
              </div>
              <select
                value={settings.displayMonitor ?? ""}
                onFocus={onRefreshMonitors}
                onChange={(e) =>
                  onUpdateDisplayConfig({ monitor: e.target.value || null })
                }
                className="bg-notch-fg/10 rounded-notch-input px-2 py-1 text-notch-sm outline-none"
              >
                {monitors.map((m) => (
                  <option key={m.name} value={m.name} className="text-black">
                    {m.name} ({m.width}×{m.height}){m.primary ? " ★" : ""}
                  </option>
                ))}
              </select>

              <label className="flex flex-col gap-1 text-notch-xs">
                <span className="flex justify-between text-notch-dim">
                  <span>Horizontal Offset</span>
                  <span className="tabular-nums text-notch-text">
                    {settings.displayOffset}px
                  </span>
                </span>
                <input
                  type="range"
                  min={-200}
                  max={200}
                  step={4}
                  value={settings.displayOffset}
                  onChange={(e) =>
                    onUpdateDisplayConfig({ offset: Number(e.target.value) })
                  }
                  className="accent-notch-blue"
                />
              </label>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <ToggleSwitch
                  label="Hide Fullscreen"
                  checked={settings.hideFullscreen}
                  onChange={(hideFullscreen) =>
                    onUpdateDisplayConfig({ hideFullscreen })
                  }
                />
                <ToggleSwitch
                  label="Hide Maximized"
                  checked={settings.hideMaximized}
                  onChange={(hideMaximized) =>
                    onUpdateDisplayConfig({ hideMaximized })
                  }
                />
              </div>
            </div>

            <div className="rounded-notch-panel bg-notch-card p-2.5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="notch-eyebrow">
                  Preview Triggers
                </span>
                <ToggleSwitch
                  label="Auto-close"
                  checked={autoCollapsePreview}
                  onChange={setAutoCollapsePreview}
                />
              </div>

              <select
                value=""
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) runPreviewScenario(val);
                  e.target.value = "";
                }}
                className="w-full h-8.5 bg-notch-fg/10 border border-notch-border focus:border-notch-blue rounded-notch-input px-2 text-notch-sm font-medium outline-none cursor-pointer"
              >
                <option value="" className="text-black">
                  Choose an activity…
                </option>
                <option value="notification" className="text-black">
                  Notification
                </option>
                <option value="todo-alert" className="text-black">
                  Todo Due Alert (Now + Glow)
                </option>
                <option value="volume" className="text-black">
                  Volume HUD
                </option>
                <option value="brightness" className="text-black">
                  Brightness HUD
                </option>
                <option value="charging" className="text-black">
                  Charging / Unplugged
                </option>
                <option value="battery-low" className="text-black">
                  Battery Low (15%)
                </option>
                <option value="music" className="text-black">
                  Music on / off
                </option>
                <option value="karaoke" className="text-black">
                  Karaoke Lyrics
                </option>
                <option value="pomodoro" className="text-black">
                  Pomodoro
                </option>
                <option value="timer" className="text-black">
                  Timer (1:00)
                </option>
                <option value="lock" className="text-black">
                  Caps Lock HUD
                </option>
                <option value="lang" className="text-black">
                  Input Language HUD
                </option>
                <option value="airplane" className="text-black">
                  Airplane Mode HUD
                </option>
                <option value="mic" className="text-black">
                  Mic Mute Switch
                </option>
                <option value="toast" className="text-black">
                  Toast Alert
                </option>
                <option value="snap" className="text-black">
                  Snap Zones
                </option>
                <option value="drop" className="text-black">
                  Drop Actions
                </option>
                <option value="claude" className="text-black">
                  Claude Code request
                </option>
                <option value="idle" className="text-black">
                  Idle clock
                </option>
              </select>

              <div className="grid grid-cols-2 gap-1.5">
                <PillButton onClick={cycleBuddy} className="justify-center">
                  Cat → Dog → Owl
                </PillButton>
                <PillButton
                  onClick={() => demoActions.triggerCheerBuddy()}
                  className="justify-center"
                >
                  Cheer Buddy
                </PillButton>
                <PillButton
                  onClick={() => onCloseNotch?.()}
                  className="justify-center"
                >
                  Close Notch
                </PillButton>
                <PillButton
                  variant="danger"
                  onClick={() => {
                    resetSettings();
                    demoActions.resetDemoData();
                  }}
                  className="justify-center"
                >
                  <RotateCcw className="size-3" /> Reset Demo
                </PillButton>
              </div>

              <div className="text-notch-2xs leading-snug text-notch-dim">
                Single-window previews. Separate windows (Dock &amp; Eye Break)
                belong to the next stage.
              </div>
            </div>
          </div>
        )}
      </ScrollArea>
    </div>
  );
}
