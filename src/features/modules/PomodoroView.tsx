import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  FOCUS_SOUNDS,
  normalizeFocusSound,
  type FocusSoundId,
} from "../../audio/focusSound";
import {
  demoActions,
  formatTimerLen,
  getPomoRemaining,
  getStopwatchElapsed,
  getTimerLeft,
  useDemoStore,
  type PomoSubView,
} from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import {
  cleanTimerPresets,
  updateSettings,
  useSettings,
} from "../../settings/store";
import {
  Check,
  ChevronDown,
  Flag,
  Flame,
  Headphones,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  VolumeIcon,
} from "../../ui/icons";
import { BarTrack, PillButton, RoundButton, Segmented } from "../../ui/primitives";

const MIN_MS = 60_000;
const WHEEL_ROW = 22;
const PHASE_LABEL = {
  work: "Focus",
  short: "Short break",
  long: "Long break",
} as const;
const PHASE_COLOR = {
  work: "#ff6b4a",
  short: "#30d158",
  long: "#64d2ff",
} as const;
const SW_COLOR = "#ffd60a";
const TM_COLOR = "#ff9f0a";

function fmtSecondsClock(secInput: number): string {
  const sec = !Number.isFinite(secInput) || secInput < 0 ? 0 : Math.floor(secInput);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function fmtStopwatch(ms: number, tenths = true): string {
  const safe = Math.max(0, ms);
  const t = Math.floor(safe / 100);
  const d = t % 10;
  const s = Math.floor(t / 10) % 60;
  const m = Math.floor(t / 600) % 60;
  const h = Math.floor(t / 36000);
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}${tenths ? `.${d}` : ""}`;
}

function fmtDurationSummary(secsInput: number): string {
  const secs = Math.round(secsInput || 0);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return secs > 0 ? `${secs}s` : "0m";
}

function fmtHm(ts: number, h24: boolean): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: h24 ? "2-digit" : "numeric",
    minute: "2-digit",
    hour12: !h24,
  });
}

function fmtChipMin(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function wrapUnit(unit: "h" | "m", value: number): number {
  const mod = unit === "h" ? 24 : 60;
  return ((value % mod) + mod) % mod;
}

function msToWheelPick(ms: number): { h: number; m: number } {
  const totalMin = Math.max(0, Math.min(23 * 60 + 59, Math.round(ms / MIN_MS)));
  return { h: Math.floor(totalMin / 60), m: totalMin % 60 };
}

function ProgressRing({
  frac,
  color,
  big,
  small,
  compact = false,
}: {
  frac: number;
  color: string;
  big: string;
  small: string;
  compact?: boolean;
}) {
  const r = 50;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, frac));
  return (
    <div className="relative size-[116px] flex-none">
      <svg viewBox="0 0 116 116" className="size-full -rotate-90">
        <circle
          cx="58"
          cy="58"
          r={r}
          fill="none"
          stroke="rgba(var(--notch-fg), 0.12)"
          strokeWidth="7"
        />
        <circle
          cx="58"
          cy="58"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - clamped)}
          className="transition-[stroke-dashoffset] duration-500 ease-linear"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <b
          className={`${compact ? "text-[22px]" : "text-[2rem]"} font-bold tabular-nums tracking-[-0.5px] leading-none`}
        >
          {big}
        </b>
        <small className="text-notch-caption font-semibold uppercase tracking-[0.06em] text-notch-dim mt-1">
          {small}
        </small>
      </div>
    </div>
  );
}

export default function PomodoroView({
  onOpenSettings,
  holdOpen,
  releaseHold,
}: ModuleViewProps) {
  const settings = useSettings();
  const { data, pomoSubView } = useDemoStore();
  const [now, setNow] = useState(() => Date.now());
  const [soundOpen, setSoundOpen] = useState(false);

  const presets = useMemo(
    () => cleanTimerPresets(settings.timerPresets),
    [settings.timerPresets],
  );

  // Timer Wheel state (hours 0..23, minutes 0..59)
  const [pick, setPick] = useState<{ h: number; m: number }>(() =>
    msToWheelPick(
      settings.timerRemember && data.timer.last > 0
        ? data.timer.last
        : (presets[0] || 25) * MIN_MS,
    ),
  );
  const [wheelOffs, setWheelOffs] = useState<{ h: number; m: number }>({
    h: 0,
    m: 0,
  });

  const pickRef = useRef(pick);
  pickRef.current = pick;
  const glideRafRef = useRef<{ h: number; m: number }>({ h: 0, m: 0 });
  const wheelAccRef = useRef<{ h: number; m: number }>({ h: 0, m: 0 });
  const colRefs = useRef<{
    h: HTMLDivElement | null;
    m: HTMLDivElement | null;
  }>({ h: null, m: null });
  const wasTimerActiveRef = useRef<boolean | null>(null);

  const soundBtnRef = useRef<HTMLButtonElement | null>(null);
  const soundPopRef = useRef<HTMLDivElement | null>(null);

  const setView = useCallback((next: PomoSubView) => {
    demoActions.setPomoSubView(next);
  }, []);

  // Re-seed wheel whenever Timer stops/resets to inactive
  useEffect(() => {
    if (data.timer.active !== wasTimerActiveRef.current) {
      if (!data.timer.active) {
        const startMs =
          settings.timerRemember && data.timer.last > 0
            ? data.timer.last
            : (presets[0] || 25) * MIN_MS;
        setPick(msToWheelPick(startMs));
        setWheelOffs({ h: 0, m: 0 });
      }
      wasTimerActiveRef.current = data.timer.active;
    }
  }, [data.timer.active, data.timer.last, presets, settings.timerRemember]);

  // Close sound popover if leaving pomodoro sub-view
  useEffect(() => {
    if (pomoSubView !== "pomodoro" && soundOpen) {
      setSoundOpen(false);
    }
  }, [pomoSubView, soundOpen]);

  // Hold notch open while sound popover is open & bind Escape / outside click
  useEffect(() => {
    if (!soundOpen) return;
    holdOpen("pomo-sound-pop");
    const onMouseDown = (e: MouseEvent) => {
      const t = e.target as Node | null;
      if (
        t &&
        !soundPopRef.current?.contains(t) &&
        !soundBtnRef.current?.contains(t)
      ) {
        setSoundOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setSoundOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      releaseHold("pomo-sound-pop");
    };
  }, [holdOpen, releaseHold, soundOpen]);

  // 100ms UI tick for smooth stopwatch tenths & live countdowns (zero storage writes)
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, []);

  // Cancel wheel RAFs on unmount
  useEffect(() => {
    return () => {
      if (glideRafRef.current.h) window.cancelAnimationFrame(glideRafRef.current.h);
      if (glideRafRef.current.m) window.cancelAnimationFrame(glideRafRef.current.m);
    };
  }, []);

  const glideUnit = useCallback((u: "h" | "m", fromOffset: number) => {
    if (glideRafRef.current[u]) {
      window.cancelAnimationFrame(glideRafRef.current[u]);
    }
    const t0 = performance.now();
    const frame = (ts: number) => {
      const p = Math.min(1, (ts - t0) / 160);
      const val = fromOffset * (1 - p) ** 3;
      setWheelOffs((prev) => ({ ...prev, [u]: val }));
      if (p < 1) {
        glideRafRef.current[u] = window.requestAnimationFrame(frame);
      } else {
        glideRafRef.current[u] = 0;
      }
    };
    glideRafRef.current[u] = window.requestAnimationFrame(frame);
  }, []);

  const turnWheel = useCallback(
    (u: "h" | "m", by: number) => {
      if (!by) return;
      setPick((prev) => ({ ...prev, [u]: wrapUnit(u, prev[u] + by) }));
      glideUnit(u, Math.sign(by) * WHEEL_ROW);
    },
    [glideUnit],
  );

  const pickMs = (pick.h * 60 + pick.m) * MIN_MS;

  const handleStartWheelTimer = useCallback(() => {
    if (pickMs > 0) {
      demoActions.startTimer(pickMs);
    }
  }, [pickMs]);

  const handleWheelEvent = (u: "h" | "m", e: ReactWheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    wheelAccRef.current[u] += e.deltaY;
    if (Math.abs(wheelAccRef.current[u]) >= 30) {
      turnWheel(u, Math.sign(wheelAccRef.current[u]));
      wheelAccRef.current[u] = 0;
    }
  };

  const handleWheelPointerDown = (
    u: "h" | "m",
    e: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    if (glideRafRef.current[u]) {
      window.cancelAnimationFrame(glideRafRef.current[u]);
      glideRafRef.current[u] = 0;
    }
    const col = e.currentTarget;
    col.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    const v0 = pickRef.current[u];
    let moved = false;
    let lastOffset = 0;

    const onMove = (ev: PointerEvent) => {
      const dy = ev.clientY - y0;
      if (Math.abs(dy) > 3) moved = true;
      if (!moved) return;
      const steps = Math.round(-dy / WHEEL_ROW);
      lastOffset = dy + steps * WHEEL_ROW;
      setPick((prev) => ({ ...prev, [u]: wrapUnit(u, v0 + steps) }));
      setWheelOffs((prev) => ({ ...prev, [u]: lastOffset }));
    };

    const onUp = (ev: PointerEvent) => {
      col.removeEventListener("pointermove", onMove);
      col.removeEventListener("pointerup", onUp);
      col.removeEventListener("pointercancel", onUp);
      if (moved) {
        glideUnit(u, lastOffset);
        return;
      }
      const r = col.getBoundingClientRect();
      const by = Math.round((ev.clientY - (r.top + r.height / 2)) / WHEEL_ROW);
      turnWheel(u, by);
      col.focus();
    };

    col.addEventListener("pointermove", onMove);
    col.addEventListener("pointerup", onUp);
    col.addEventListener("pointercancel", onUp);
  };

  const handleWheelKeyDown = (
    u: "h" | "m",
    e: ReactKeyboardEvent<HTMLDivElement>,
  ) => {
    const stepMap: Record<string, number> = {
      ArrowUp: 1,
      ArrowDown: -1,
      PageUp: 5,
      PageDown: -5,
    };
    const by = stepMap[e.key];
    if (by) {
      e.preventDefault();
      turnWheel(u, by);
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      colRefs.current[u === "h" ? "m" : "h"]?.focus();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      handleStartWheelTimer();
    }
  };

  // Clamp sound popover cleanly inside the container
  const [popPos, setPopPos] = useState<{ top: number; right: number }>({
    top: 32,
    right: 0,
  });
  useLayoutEffect(() => {
    if (!soundOpen) return;
    setPopPos({ top: 0, right: 0 });
  }, [soundOpen]);

  const soundId: FocusSoundId = normalizeFocusSound(settings.focusSound);
  const soundName =
    soundId === "off"
      ? "Sound"
      : (FOCUS_SOUNDS.find((s) => s.id === soundId)?.label ?? "Sound");
  const soundVol = Math.max(
    0,
    Math.min(100, Number(settings.focusSoundVolume ?? 70)),
  );

  // Derived live values
  const pomoRem = getPomoRemaining(data.pomo, now);
  const pomoFrac = data.pomo.total > 0 ? 1 - pomoRem / data.pomo.total : 0;
  const cycles = Math.max(2, data.pomo.cycles);
  const inCycle = data.pomo.cycle % cycles;

  const timerLeft = getTimerLeft(data.timer, now);
  const timerProgress =
    data.timer.total > 0
      ? Math.max(0, Math.min(100, (1 - timerLeft / data.timer.total) * 100))
      : 0;

  const swMs = getStopwatchElapsed(data.stopwatch, now);
  const swLaps = data.stopwatch.laps;

  return (
    <div className="relative h-full flex items-center gap-[18px] pt-2">
      {/* Left Visual Column */}
      {pomoSubView === "pomodoro" && (
        <ProgressRing
          frac={pomoFrac}
          color={PHASE_COLOR[data.pomo.phase]}
          big={fmtSecondsClock(pomoRem / 1000)}
          small={PHASE_LABEL[data.pomo.phase]}
        />
      )}

      {pomoSubView === "stopwatch" && (
        <ProgressRing
          frac={(swMs % 60_000) / 60_000}
          color={SW_COLOR}
          big={fmtStopwatch(swMs)}
          small={
            data.stopwatch.running
              ? "Stopwatch"
              : swMs > 0
                ? "Paused"
                : "Stopwatch"
          }
          compact
        />
      )}

      {pomoSubView === "timer" && (
        <div className="w-[172px] flex-none flex items-center justify-center self-stretch">
          {!data.timer.active ? (
            <div
              dir="ltr"
              className="relative flex items-center h-[min(116px,100%)] px-1.5"
            >
              <div className="absolute inset-x-0 top-1/2 h-[30px] mt-[-15px] rounded-notch-input bg-notch-fg/10 pointer-events-none" />
              {(["h", "m"] as const).map((unit) => (
                <div key={unit} className="contents">
                  <div
                    ref={(el) => {
                      colRefs.current[unit] = el;
                    }}
                    tabIndex={0}
                    role="spinbutton"
                    aria-valuemin={0}
                    aria-valuemax={unit === "h" ? 23 : 59}
                    aria-valuenow={pick[unit]}
                    aria-label={unit === "h" ? "Hours" : "Minutes"}
                    onWheel={(e) => handleWheelEvent(unit, e)}
                    onPointerDown={(e) => handleWheelPointerDown(unit, e)}
                    onKeyDown={(e) => handleWheelKeyDown(unit, e)}
                    className="mask-[linear-gradient(transparent,#000_30%,#000_70%,transparent)] relative w-[40px] h-full cursor-ns-resize touch-none outline-none rounded-notch-input focus-visible:shadow-[inset_0_0_0_1.5px_rgba(255,159,10,0.7)] focus:shadow-[inset_0_0_0_1.5px_rgba(255,159,10,0.7)]"
                  >
                    {[-3, -2, -1, 0, 1, 2, 3].map((k) => {
                      const y = k * WHEEL_ROW + wheelOffs[unit];
                      const far = Math.min(1, Math.abs(y) / (WHEEL_ROW * 2.6));
                      const val = wrapUnit(unit, pick[unit] + k);
                      return (
                        <i
                          key={k}
                          className={`absolute inset-x-0 top-1/2 h-[22px] mt-[-11px] leading-[22px] text-center not-italic text-[20px] font-semibold tabular-nums pointer-events-none ${
                            k === 0
                              ? "text-notch-text"
                              : "text-notch-dim"
                          }`}
                          style={{
                            transform: `translateY(${y.toFixed(1)}px) scale(${(1 - far * 0.22).toFixed(3)})`,
                            opacity: Number((1 - far * 0.85).toFixed(3)),
                          }}
                        >
                          {String(val).padStart(2, "0")}
                        </i>
                      );
                    })}
                  </div>
                  <span
                    className={`relative pl-0.5 text-notch-base font-semibold text-notch-dim ${
                      unit === "h" ? "w-[44px]" : "w-[30px]"
                    }`}
                  >
                    {unit === "h" ? (pick.h === 1 ? "hour" : "hours") : "min"}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="w-full flex flex-col gap-1 mt-1">
              <b className="text-notch-hero font-bold leading-[1.05] tracking-[-0.5px] tabular-nums">
                {fmtSecondsClock(Math.ceil(timerLeft / 1000))}
              </b>
              <span className="text-notch-sm text-notch-dim tabular-nums truncate">
                {data.timer.running && data.timer.endsAt
                  ? `of ${formatTimerLen(data.timer.total)} · ends ${fmtHm(data.timer.endsAt, settings.clock24h)}`
                  : `of ${formatTimerLen(data.timer.total)} · paused`}
              </span>
              <BarTrack
                percent={timerProgress}
                color={TM_COLOR}
                heightClass="h-1"
                className="mt-2"
              />
            </div>
          )}
        </div>
      )}

      {/* Middle Main Column */}
      <div className="flex-1 min-w-0 self-stretch flex flex-col gap-2 items-start">
        {/* Top Switch + Focus Sound Button */}
        <div className="@container self-stretch flex items-center gap-2 min-w-0">
          <Segmented<PomoSubView>
            value={pomoSubView}
            onChange={setView}
            className="min-w-0 overflow-hidden"
            options={[
              { id: "pomodoro", label: "Pomodoro" },
              { id: "timer", label: "Timer" },
              { id: "stopwatch", label: "Stopwatch" },
            ]}
          />

          {pomoSubView === "pomodoro" && (
            <button
              ref={soundBtnRef}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSoundOpen((v) => !v);
              }}
              title="Background sound while you focus"
              aria-haspopup="listbox"
              aria-expanded={soundOpen}
              className={`ml-auto flex-[0_1_auto] min-w-0 h-8 px-2.5 rounded-notch-input bg-notch-faint hover:bg-notch-fg/15 inline-flex items-center gap-1.5 text-notch-sm font-semibold transition-colors @max-[319px]:flex-none @max-[319px]:w-8 @max-[319px]:px-0 @max-[319px]:justify-center ${
                soundId !== "off"
                  ? "text-notch-text"
                  : "text-notch-dim"
              } ${soundOpen ? "bg-notch-fg/15" : ""}`}
            >
              <Headphones
                className="size-[11px] flex-none"
                style={soundId !== "off" ? { color: "#ff6b4a" } : undefined}
              />
              <span className="truncate @max-[319px]:hidden">{soundName}</span>
              <ChevronDown className="size-3 flex-none opacity-75 @max-[319px]:hidden" />
            </button>
          )}
        </div>

        {/* Sub-view Body */}
        <div className="flex-1 min-h-0 flex flex-col justify-center items-start gap-3">
          {pomoSubView === "pomodoro" && (
            <>
              <Segmented<"work" | "short" | "long">
                value={data.pomo.phase}
                onChange={(ph) => demoActions.setPomoPhase(ph)}
                options={[
                  { id: "work", label: "Focus" },
                  { id: "short", label: "Short break" },
                  { id: "long", label: "Long break" },
                ]}
              />
              <div className="flex items-center gap-3">
                <RoundButton
                  onClick={() => demoActions.resetPomo()}
                  title="Reset"
                >
                  <RotateCcw className="size-3.5" />
                </RoundButton>
                <RoundButton
                  size="lg"
                  onClick={() => demoActions.togglePomo()}
                  title="Start / pause"
                  className="bg-notch-text! text-notch-bg!"
                >
                  {data.pomo.running ? (
                    <Pause className="size-4 fill-current" />
                  ) : (
                    <Play className="size-4 fill-current ml-0.5" />
                  )}
                </RoundButton>
                <RoundButton
                  onClick={() => demoActions.skipPomo()}
                  title="Skip"
                >
                  <SkipForward className="size-3.5" />
                </RoundButton>
                <div className="flex items-center gap-1.5 ml-1">
                  {Array.from({ length: cycles }, (_, i) => (
                    <i
                      key={i}
                      className={`size-2 rounded-full ${
                        i < inCycle
                          ? "bg-pomo-coral"
                          : "bg-notch-fg/15"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </>
          )}

          {pomoSubView === "timer" && !data.timer.active && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {presets.map((m) => {
                  const active = m * MIN_MS === pickMs;
                  return (
                    <button
                      key={m}
                      type="button"
                      title={formatTimerLen(m * MIN_MS)}
                      onClick={() => {
                        setPick(msToWheelPick(m * MIN_MS));
                        setWheelOffs({ h: 0, m: 0 });
                      }}
                      className={`h-6 min-w-[34px] px-2.5 rounded-full text-notch-sm font-semibold tabular-nums transition-colors ${
                        active
                          ? "bg-notch-orange/22 text-notch-orange"
                          : "bg-notch-faint text-notch-text hover:bg-notch-fg/15"
                      }`}
                    >
                      {fmtChipMin(m)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  title="Edit presets"
                  onClick={() => onOpenSettings("pomodoro")}
                  className="size-6 rounded-full bg-notch-faint hover:bg-notch-fg/15 text-notch-dim hover:text-notch-text grid place-items-center transition-colors"
                >
                  <Pencil className="size-2.5" />
                </button>
              </div>
              <div className="flex items-center gap-2.5">
                <PillButton
                  size="lg"
                  disabled={pickMs === 0}
                  onClick={handleStartWheelTimer}
                  className="bg-notch-text! text-notch-bg! text-notch-base"
                >
                  <Play className="size-3 fill-current" />
                  <span>
                    {pickMs > 0 ? `Start ${formatTimerLen(pickMs)}` : "Start"}
                  </span>
                </PillButton>
                {pickMs > 0 && (
                  <span className="text-notch-xs text-notch-dim tabular-nums">
                    Ends at {fmtHm(now + pickMs, settings.clock24h)}
                  </span>
                )}
              </div>
            </>
          )}

          {pomoSubView === "timer" && data.timer.active && (
            <div className="flex items-center gap-3">
              <RoundButton
                size="lg"
                onClick={() => demoActions.toggleTimer()}
                title={data.timer.running ? "Pause" : "Resume"}
                className="bg-notch-text! text-notch-bg!"
              >
                {data.timer.running ? (
                  <Pause className="size-4 fill-current" />
                ) : (
                  <Play className="size-4 fill-current ml-0.5" />
                )}
              </RoundButton>
              <RoundButton
                onClick={() => demoActions.stopTimer()}
                title="Stop"
              >
                <Square className="size-3 fill-current" />
              </RoundButton>
              <PillButton
                size="lg"
                onClick={() => demoActions.addTimerMs(MIN_MS)}
                className="tabular-nums"
              >
                +1 min
              </PillButton>
              <PillButton
                size="lg"
                onClick={() => demoActions.addTimerMs(5 * MIN_MS)}
                className="tabular-nums"
              >
                +5 min
              </PillButton>
            </div>
          )}

          {pomoSubView === "stopwatch" && (
            <div className="flex items-center gap-3">
              <RoundButton
                onClick={() => demoActions.resetStopwatch()}
                title="Reset"
              >
                <RotateCcw className="size-3.5" />
              </RoundButton>
              <RoundButton
                size="lg"
                onClick={() => demoActions.toggleStopwatch()}
                title="Start / pause"
                className="bg-notch-text! text-notch-bg!"
              >
                {data.stopwatch.running ? (
                  <Pause className="size-4 fill-current" />
                ) : (
                  <Play className="size-4 fill-current ml-0.5" />
                )}
              </RoundButton>
              <RoundButton
                disabled={!data.stopwatch.running}
                onClick={() => demoActions.lapStopwatch()}
                title="Lap"
              >
                <Flag className="size-3.5" />
              </RoundButton>
            </div>
          )}
        </div>
      </div>

      {/* Right Side Column */}
      {pomoSubView === "pomodoro" && (
        <div className="w-[150px] flex-none flex flex-col gap-2">
          <div className="rounded-notch-card bg-notch-card px-3 py-2.5 flex flex-col gap-1">
            <div className="text-notch-caption font-semibold uppercase tracking-[0.04em] text-notch-dim flex items-center gap-1.5">
              <Flame className="size-3 text-pomo-coral" />
              <span>Today</span>
            </div>
            <div className="text-notch-kpi font-bold leading-none tabular-nums">
              {data.pomo.sessionsToday}
            </div>
            <div className="text-notch-xs text-notch-dim">
              sessions · {fmtDurationSummary(data.pomo.focusTodayMs / 1000)}{" "}
              focused
            </div>
          </div>
          <div className="text-notch-xs text-notch-dim tabular-nums">
            {data.pomo.running && data.pomo.endsAt
              ? `Ends at ${fmtHm(data.pomo.endsAt, settings.clock24h)}`
              : "Paused"}
          </div>
        </div>
      )}

      {pomoSubView === "stopwatch" && (
        <div className="w-[170px] flex-none flex flex-col gap-1">
          {swLaps.length > 0 ? (
            swLaps
              .map((t, i) => ({
                n: i + 1,
                split: t - (swLaps[i - 1] ?? 0),
                total: t,
              }))
              .reverse()
              .slice(0, 4)
              .map((l) => (
                <div
                  key={l.n}
                  className="grid grid-cols-[44px_1fr_auto] items-baseline gap-1.5 text-notch-sm tabular-nums py-[3px] border-b border-notch-fg/8"
                >
                  <span className="text-notch-dim">Lap {l.n}</span>
                  <b className="font-semibold">{fmtStopwatch(l.split)}</b>
                  <span className="text-notch-dim">
                    {fmtStopwatch(l.total)}
                  </span>
                </div>
              ))
          ) : (
            <div className="text-notch-xs text-notch-dim leading-snug">
              {data.stopwatch.running
                ? "Lap marks a split"
                : "Counts up from zero. Keeps running while Tonznook is closed."}
            </div>
          )}
        </div>
      )}

      {/* Background Sound Picker Popover */}
      {soundOpen && pomoSubView === "pomodoro" && (
        <div
          ref={soundPopRef}
          onClick={(e) => e.stopPropagation()}
          style={{ top: popPos.top, right: popPos.right }}
          className="fs-pop absolute z-40 w-[330px] max-w-full rounded-2xl border border-notch-border bg-notch-bg p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)] flex flex-col gap-0.5"
        >
          <div className="flex items-baseline justify-between gap-2.5 px-2 pt-0.5 pb-1 text-notch-xs font-semibold text-notch-dim">
            <span>Background sound</span>
            <small className="text-notch-caption font-medium truncate">
              Plays while you focus
            </small>
          </div>

          <div
            role="listbox"
            aria-label="Background sound"
            className="grid grid-cols-3 gap-0.5"
          >
            {FOCUS_SOUNDS.map((s) => {
              const on = s.id === soundId;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => {
                    if (s.id !== soundId) {
                      updateSettings({ focusSound: s.id });
                    }
                  }}
                  className={`h-[24px] px-2 rounded-notch-control flex items-center justify-between gap-1.5 text-notch-xs font-medium min-w-0 transition-colors ${
                    on
                      ? "bg-notch-green/16 text-notch-green font-semibold"
                      : "text-notch-text hover:bg-notch-fg/10"
                  }`}
                >
                  <span className="truncate">{s.label}</span>
                  {on && <Check className="size-3 flex-none" />}
                </button>
              );
            })}
          </div>

          <div
            dir="ltr"
            className="flex items-center gap-2 h-9 px-2 mt-1 border-t border-notch-fg/8"
          >
            <VolumeIcon
              level={soundVol}
              muted={soundVol === 0}
              className="size-3.5 flex-none text-notch-dim"
            />
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={soundVol}
              aria-label="Background sound volume"
              onChange={(e) =>
                updateSettings({ focusSoundVolume: Number(e.target.value) })
              }
              className="flex-1 h-1 accent-pomo-coral cursor-pointer"
            />
            <b className="w-[34px] flex-none text-notch-xs font-semibold text-notch-dim text-right tabular-nums">
              {soundVol}%
            </b>
          </div>
        </div>
      )}
    </div>
  );
}
