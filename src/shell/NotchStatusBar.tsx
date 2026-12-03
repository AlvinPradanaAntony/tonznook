import { useEffect, useRef, useState } from "react";
import type { TransientActivity } from "../demo/demoStore";
import type { DemoState } from "../demo/fixtures";
import { getPageTitle } from "../notch/tabs/registry";
import type { TonznookSettings } from "../settings/store";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Sun,
  VolumeIcon,
  Zap,
} from "../ui/icons";
import { BarTrack, IconButton } from "../ui/primitives";
import { HeaderActionsSlot } from "./headerContext";
import type { ActivePageId } from "./useNotchState";
import { useWheelTabSwitch } from "./useWheelTabSwitch";

interface NotchStatusBarProps {
  isOpen: boolean;
  activePage: ActivePageId;
  dockPinned: boolean;
  settings: TonznookSettings;
  demo: DemoState;
  transient: TransientActivity | null;
  canPrevTab: boolean;
  canNextTab: boolean;
  onPrevTab: () => void;
  onNextTab: () => void;
  onToggleDockPin: () => void;
}

export function NotchStatusBar({
  isOpen,
  activePage,
  dockPinned,
  settings,
  demo,
  transient,
  canPrevTab,
  canNextTab,
  onPrevTab,
  onNextTab,
  onToggleDockPin,
}: NotchStatusBarProps) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useWheelTabSwitch(barRef, {
    isOpen,
    onStep: (dir) => {
      if (dir < 0 && canPrevTab) onPrevTab();
      else if (dir > 0 && canNextTab) onNextTab();
    },
  });

  // Clock refresh once every 15 seconds while open.
  useEffect(() => {
    if (!isOpen) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  const dateObj = new Date(now);
  const dayStr = dateObj.toLocaleDateString([], { weekday: "short" });
  const timeStr = dateObj.toLocaleTimeString([], {
    hour: settings.clock24h ? "2-digit" : "numeric",
    minute: "2-digit",
    hour12: !settings.clock24h,
  });
  const fullDateStr = dateObj.toLocaleDateString([], {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  const hudShowing =
    transient !== null &&
    transient.until > now &&
    (transient.kind === "hud-volume" ||
      transient.kind === "hud-brightness" ||
      transient.kind === "toast");

  const hudPayload = hudShowing ? (
    transient.kind === "hud-volume" ? (
      <>
        <VolumeIcon
          level={demo.volume.level}
          muted={demo.volume.muted}
          className="size-3.5 flex-none"
        />
        <BarTrack
          percent={demo.volume.muted ? 0 : demo.volume.level}
          color="var(--notch-text)"
          className="w-[100px] max-w-full bg-notch-fg/18"
        />
        <span className="text-notch-xs font-semibold tabular-nums">
          {demo.volume.muted ? "Muted" : `${demo.volume.level}%`}
        </span>
      </>
    ) : transient.kind === "hud-brightness" ? (
      <>
        <Sun className="size-3.5 flex-none" />
        <BarTrack
          percent={demo.brightness.level}
          color="var(--notch-text)"
          className="w-[100px] max-w-full bg-notch-fg/18"
        />
        <span className="text-notch-xs font-semibold tabular-nums">
          {demo.brightness.level}%
        </span>
      </>
    ) : (
      <span
        className="text-notch-sm font-semibold truncate text-notch-dim"
        style={transient.toastColor ? { color: transient.toastColor } : undefined}
      >
        {transient.toastTitle}
        {transient.toastSub ? ` · ${transient.toastSub}` : ""}
      </span>
    )
  ) : null;

  const pageTitle = getPageTitle(activePage);
  const batt = demo.power;
  const battLow = batt.level <= 20 && !batt.pluggedIn;

  return (
    <div
      ref={barRef}
      className="h-7 mb-1.5 px-0.5 grid items-center gap-2 flex-none select-none"
      style={{ gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)" }}
    >
      {/* Left: DAY, Time + Left Navigation Arrow */}
      <div className="justify-self-start flex items-center gap-1.5 min-w-0">
        {settings.headerClock && (
          <div
            title={fullDateStr}
            className="flex items-baseline gap-1 text-notch-sm leading-none whitespace-nowrap pointer-events-none"
          >
            <span className="font-medium text-notch-dim">
              {dayStr},
            </span>
            <span className="font-[650] tabular-nums text-notch-text">
              {timeStr}
            </span>
          </div>
        )}

        <IconButton
          size="xs"
          tone="ghost"
          tabIndex={-1}
          disabled={!canPrevTab}
          onMouseDown={(e) => {
            if (e.button === 0) e.preventDefault();
          }}
          onClick={onPrevTab}
          title="Previous tab"
          className="disabled:opacity-25"
        >
          <ChevronLeft className="size-3.5" />
        </IconButton>
      </div>

      {/* Center: Clickable Active Tab/Page Title (opens & pins floating dock; crossfades to Transient HUD) */}
      <div className="justify-self-center min-w-0 max-w-full grid place-items-center">
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            if (e.button === 0) e.preventDefault();
          }}
          onClick={onToggleDockPin}
          title={
            dockPinned
              ? "Unpin & hide floating dock"
              : "Open & pin floating dock"
          }
          className={`col-start-1 row-start-1 h-6 px-2 rounded-notch-control inline-flex items-center gap-1 max-w-full transition-[opacity,background-color,color] duration-200 ${
            hudShowing
              ? "opacity-0 pointer-events-none"
              : "opacity-100 pointer-events-auto"
          } ${
            dockPinned
              ? "bg-notch-blue/18 text-notch-text"
              : "text-notch-text hover:bg-notch-faint"
          }`}
        >
          <span className="text-notch-base font-semibold tracking-[0.01em] truncate">
            {pageTitle}
          </span>
          <ChevronDown
            className={`size-3 flex-none transition-transform duration-200 ${
              dockPinned
                ? "rotate-180 text-notch-blue"
                : "text-notch-dim"
            }`}
          />
        </button>

        <div
          className={`col-start-1 row-start-1 flex items-center justify-center gap-2 max-w-full overflow-hidden pointer-events-none transition-opacity duration-200 ${
            hudShowing ? "opacity-100" : "opacity-0"
          }`}
        >
          {hudPayload}
        </div>
      </div>

      {/* Right: Right Navigation Arrow + Contextual Actions + Battery Status */}
      <div className="justify-self-end flex items-center gap-2 flex-none">
        <IconButton
          size="xs"
          tone="ghost"
          tabIndex={-1}
          disabled={!canNextTab}
          onMouseDown={(e) => {
            if (e.button === 0) e.preventDefault();
          }}
          onClick={onNextTab}
          title="Next tab"
          className="disabled:opacity-25"
        >
          <ChevronRight className="size-3.5" />
        </IconButton>

        <HeaderActionsSlot />

        {settings.batteryEnabled && batt.hasBattery && (
          <div
            className="flex items-center gap-1.5 text-notch-sm font-semibold tabular-nums text-notch-text"
            title={`Battery ${batt.level}%${batt.charging ? " · Charging" : ""}`}
          >
            {settings.showBatteryPercent && <span>{batt.level}%</span>}
            {settings.batteryStyle === "ring" ? (
              <div className="relative size-4">
                <svg viewBox="0 0 18 18" className="size-full -rotate-90">
                  <circle
                    cx="9"
                    cy="9"
                    r="7"
                    fill="none"
                    stroke="rgba(var(--notch-fg), 0.22)"
                    strokeWidth="2.4"
                  />
                  <circle
                    cx="9"
                    cy="9"
                    r="7"
                    fill="none"
                    stroke={
                      batt.charging
                        ? "var(--notch-green)"
                        : battLow
                          ? "var(--notch-red)"
                          : "var(--notch-text)"
                    }
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={100}
                    strokeDashoffset={100 - batt.level}
                    className="transition-[stroke-dasharray,stroke] duration-500 ease-out"
                  />
                </svg>
                {batt.charging && (
                  <Zap className="size-2 absolute inset-0 m-auto text-notch-green fill-current" />
                )}
              </div>
            ) : (
              <div className="relative w-[25px] h-[12px] border border-notch-fg/50 rounded-notch-micro p-0.5">
                <div
                  className="h-full rounded-[1.5px] transition-[width,background-color] duration-500 ease-out"
                  style={{
                    width: `${batt.level}%`,
                    backgroundColor: batt.charging
                      ? "var(--notch-green)"
                      : battLow
                        ? "var(--notch-red)"
                        : "var(--notch-text)",
                  }}
                />
                <span className="absolute right-[-3px] top-1 w-[2px] h-[4px] rounded-r-[2px] bg-notch-fg/50" />
                {batt.charging && (
                  <Zap className="size-2.5 absolute inset-0 m-auto text-white drop-shadow fill-current" />
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
