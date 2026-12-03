import { useEffect, useState } from "react";
import {
  demoActions,
  getPomoRemaining,
  getStopwatchElapsed,
  getTimerLeft,
  useDemoStore,
} from "../../demo/demoStore";
import { getEnabledTabs } from "../../notch/tabs/registry";
import { useSettings, type ModuleId } from "../../settings/store";
import {
  Check,
  Coffee,
  Lock,
  LogOut,
  Minus,
  Monitor,
  Moon,
  Pause,
  Pipette,
  Play,
  Plus,
  Power,
  RotateCcw,
  RotateCw,
  Settings,
  SkipForward,
  Square,
  Timer,
  ModuleIcon,
} from "../../ui/icons";
import { Field, PillButton } from "../../ui/primitives";
import { BentoCard, fmtSecs, parseCustomDurationMs } from "./bentoShared";

type MiniTab = "timer" | "stopwatch" | "focus" | "todo" | "apps";

const TIMER_CHIPS = [
  { label: "1m", ms: 60_000 },
  { label: "5m", ms: 5 * 60_000 },
  { label: "10m", ms: 10 * 60_000 },
  { label: "15m", ms: 15 * 60_000 },
  { label: "25m", ms: 25 * 60_000 },
  { label: "45m", ms: 45 * 60_000 },
  { label: "1h", ms: 60 * 60_000 },
];

export function BentoControlsView({
  onOpenSettings,
  onOpenModule,
  onOpenSnap,
}: {
  onOpenSettings: () => void;
  onOpenModule: (mod: ModuleId) => void;
  onOpenSnap: () => void;
}) {
  const settings = useSettings();
  const { data } = useDemoStore();
  const [miniTab, setMiniTab] = useState<MiniTab>("timer");
  const [customTime, setCustomTime] = useState("");
  const [todoDraft, setTodoDraft] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const needsTick =
    (miniTab === "timer" && data.timer.active && data.timer.running) ||
    (miniTab === "stopwatch" && data.stopwatch.running) ||
    (miniTab === "focus" && data.pomo.running);

  useEffect(() => {
    setNow(Date.now());
    if (!needsTick) return;
    const id = window.setInterval(
      () => setNow(Date.now()),
      miniTab === "stopwatch" ? 100 : 1000,
    );
    return () => window.clearInterval(id);
  }, [miniTab, needsTick]);

  const enabledTabs = getEnabledTabs(settings);

  const powerActions = [
    {
      id: "lock",
      label: "Lock",
      icon: <Lock className="size-4" />,
      onClick: () =>
        demoActions.showToast("Session Lock", "Preview mode (not locked)", "#0a84ff"),
    },
    {
      id: "sleep",
      label: "Sleep",
      icon: <Moon className="size-4" />,
      onClick: () =>
        demoActions.showToast("Sleep", "Preview mode (system stays awake)", "#64d2ff"),
    },
    {
      id: "signout",
      label: "Sign out",
      icon: <LogOut className="size-4" />,
      onClick: () =>
        demoActions.showToast("Sign out", "Preview mode (session active)", "#ff9f0a"),
    },
    {
      id: "restart",
      label: "Restart",
      icon: <RotateCw className="size-4" />,
      onClick: () =>
        demoActions.showToast("Restart", "Preview mode (requires confirmation)", "#ff9f0a"),
    },
    {
      id: "shutdown",
      label: "Shut down",
      icon: <Power className="size-4" />,
      onClick: () =>
        demoActions.showToast("Shut down", "Preview mode (requires confirmation)", "#ff453a"),
    },
  ];

  const handleCustomTimerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ms = parseCustomDurationMs(customTime);
    if (!ms) {
      demoActions.showToast("Invalid time", "Try: 20, 1h 30m, or 1:30", "#ff453a");
      return;
    }
    demoActions.startTimer(ms);
    setCustomTime("");
  };

  const timerLeftMs = getTimerLeft(data.timer, now);
  const swElapsedMs = getStopwatchElapsed(data.stopwatch, now);
  const pomoRemMs = getPomoRemaining(data.pomo, now);

  const swTenths = Math.floor(swElapsedMs / 100) % 10;
  const swSecs = Math.floor(swElapsedMs / 1000) % 60;
  const swMins = Math.floor(swElapsedMs / 60_000);

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Top Row: Power Actions */}
      <BentoCard className="h-[88px] flex-none px-4 flex items-center justify-around">
        {powerActions.map((act) => (
          <button
            key={act.id}
            type="button"
            onClick={act.onClick}
            className="group flex flex-col items-center gap-1.5"
          >
            <span className="size-10 rounded-full bg-notch-fg/5 border border-notch-border group-hover:bg-notch-fg/15 group-active:scale-95 grid place-items-center transition-all">
              {act.icon}
            </span>
            <span className="text-notch-caption text-notch-dim group-hover:text-notch-text font-medium">
              {act.label}
            </span>
          </button>
        ))}
      </BentoCard>

      {/* Bottom Row: Productivity Tabs + Quick Controls */}
      <div className="flex-1 min-h-0 grid grid-cols-[1.08fr_1fr] gap-2">
        {/* Left Tabbed Productivity Card */}
        <BentoCard className="p-2.5 flex flex-col justify-between gap-1.5">
          {/* Sub-tab header */}
          <div className="flex items-center justify-between gap-1 border-b border-notch-fg/8 pb-1">
            {(
              [
                ["timer", "TIMER"],
                ["stopwatch", "STOPWATCH"],
                ["focus", "FOCUS"],
                ["todo", "TO-DO"],
                ["apps", "APPS"],
              ] as const
            ).map(([id, label]) => {
              const active = miniTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMiniTab(id)}
                  className={`relative pb-1 text-notch-micro font-bold tracking-[0.07em] transition-colors ${
                    active
                      ? "text-notch-text"
                      : "text-notch-dim hover:text-notch-text"
                  }`}
                >
                  {label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-notch-blue" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Sub-tab body */}
          {miniTab === "timer" && (
            data.timer.active ? (
              <div className="flex-1 flex flex-col justify-between py-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-notch-kpi font-bold tabular-nums leading-none">
                    {fmtSecs(Math.ceil(timerLeftMs / 1000))}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => demoActions.addTimerMs(60_000)}
                      className="px-2 h-6 rounded-full bg-notch-faint hover:bg-notch-fg/15 text-notch-2xs font-semibold"
                    >
                      +1m
                    </button>
                    <button
                      type="button"
                      onClick={() => demoActions.toggleTimer()}
                      className="size-7 rounded-full bg-notch-blue text-white grid place-items-center"
                    >
                      {data.timer.running ? (
                        <Pause className="size-3.5 fill-current" />
                      ) : (
                        <Play className="size-3.5 fill-current ml-0.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => demoActions.stopTimer()}
                      className="size-7 rounded-full bg-notch-red/15 text-notch-red grid place-items-center"
                    >
                      <Square className="size-3 fill-current" />
                    </button>
                  </div>
                </div>
                <div className="text-notch-2xs text-notch-dim">
                  Ends with a notification, even if the notch is closed.
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-between gap-1.5">
                <div className="flex items-center justify-between gap-1">
                  {TIMER_CHIPS.map((c) => (
                    <PillButton
                      key={c.label}
                      size="sm"
                      onClick={() => demoActions.startTimer(c.ms)}
                      className="bg-notch-fg/5! border border-notch-border hover:bg-notch-blue/20! hover:border-notch-blue text-notch-caption! tabular-nums"
                    >
                      {c.label}
                    </PillButton>
                  ))}
                </div>

                <form
                  onSubmit={handleCustomTimerSubmit}
                  className="relative flex items-center"
                >
                  <Timer className="size-3.5 text-notch-dim absolute left-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={customTime}
                    onChange={(e) => setCustomTime(e.target.value)}
                    placeholder="Custom time: 20, 1h 30m or 1:30"
                    className="w-full h-8.5 pl-7 pr-2.5 rounded-full bg-notch-fg/5 border border-notch-border focus:border-notch-blue text-notch-caption text-notch-text placeholder:text-notch-dim outline-none"
                  />
                </form>

                <div className="text-notch-micro text-notch-dim truncate">
                  Ends with a notification, even if the dropdown is closed.
                </div>
              </div>
            )
          )}

          {miniTab === "stopwatch" && (
            <div className="flex-1 flex items-center justify-between gap-2">
              <div>
                <div className="text-notch-kpi font-bold tabular-nums leading-none">
                  {String(swMins).padStart(2, "0")}:{String(swSecs).padStart(2, "0")}
                  <span className="text-notch-lg text-notch-dim">
                    .{swTenths}
                  </span>
                </div>
                <div className="text-notch-2xs text-notch-dim mt-1">
                  {data.stopwatch.laps.length} laps recorded
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => demoActions.toggleStopwatch()}
                  className="px-3 h-7 rounded-full bg-notch-blue text-white text-notch-xs font-semibold inline-flex items-center gap-1"
                >
                  {data.stopwatch.running ? (
                    <>
                      <Pause className="size-3 fill-current" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="size-3 fill-current" /> Start
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => demoActions.resetStopwatch()}
                  title="Reset"
                  className="size-7 rounded-full bg-notch-faint hover:bg-notch-fg/15 grid place-items-center"
                >
                  <RotateCcw className="size-3.5" />
                </button>
              </div>
            </div>
          )}

          {miniTab === "focus" && (
            <div className="flex-1 flex items-center justify-between gap-2">
              <div>
                <div className="text-notch-micro font-bold uppercase tracking-wider text-notch-orange">
                  {data.pomo.phase === "work" ? "Focus session" : "Break"}
                </div>
                <div className="text-notch-kpi font-bold tabular-nums leading-tight">
                  {fmtSecs(Math.ceil(pomoRemMs / 1000))}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => demoActions.togglePomo()}
                  className="px-3 h-7 rounded-full bg-notch-blue text-white text-notch-xs font-semibold inline-flex items-center gap-1"
                >
                  {data.pomo.running ? (
                    <>
                      <Pause className="size-3 fill-current" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="size-3 fill-current" /> Focus
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => demoActions.skipPomo()}
                  title="Next phase"
                  className="size-7 rounded-full bg-notch-faint hover:bg-notch-fg/15 grid place-items-center"
                >
                  <SkipForward className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => demoActions.resetPomo()}
                  title="Reset"
                  className="size-7 rounded-full bg-notch-faint hover:bg-notch-fg/15 grid place-items-center"
                >
                  <RotateCcw className="size-3.5" />
                </button>
              </div>
            </div>
          )}

          {miniTab === "todo" && (
            <div className="flex-1 min-h-0 flex flex-col gap-1">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!todoDraft.trim()) return;
                  demoActions.addTodo(todoDraft);
                  setTodoDraft("");
                }}
                className="flex gap-1"
              >
                <Field
                  uiSize="xs"
                  type="text"
                  value={todoDraft}
                  onChange={(e) => setTodoDraft(e.target.value)}
                  placeholder="Quick add task…"
                  className="flex-1 min-w-0 rounded-full! px-2.5! bg-notch-fg/5! border-notch-border! text-notch-caption!"
                />
                <button
                  type="submit"
                  className="size-[24px] rounded-full bg-notch-blue text-white grid place-items-center"
                >
                  <Plus className="size-3" />
                </button>
              </form>
              <div className="flex-1 min-h-0 overflow-y-auto thin-scrollbar space-y-0.5">
                {data.todo
                  .filter((t) => !t.deletedAt && !t.done)
                  .slice(0, 3)
                  .map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => demoActions.toggleTodo(t.id)}
                      className="w-full flex items-center gap-2 px-1.5 py-1 rounded-notch-control hover:bg-notch-faint text-left"
                    >
                      <span className="size-3.5 rounded-full border border-notch-dim grid place-items-center flex-none">
                        {t.done && <Check className="size-2.5" />}
                      </span>
                      <span className="bidi-plain text-notch-xs truncate flex-1">
                        {t.text}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          )}

          {miniTab === "apps" && (
            <div className="flex-1 min-h-0 flex flex-wrap gap-1 overflow-y-auto thin-scrollbar content-start">
              {enabledTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onOpenModule(t.id)}
                  className="px-2 py-1 rounded-notch-input bg-notch-fg/5 hover:bg-notch-fg/15 text-notch-2xs font-semibold inline-flex items-center gap-1 transition-colors"
                >
                  <ModuleIcon id={t.id} className="size-3 text-notch-blue" />
                  <span>{t.shortTitle}</span>
                </button>
              ))}
            </div>
          )}
        </BentoCard>

        {/* Right Quick Tool Grid (Screenshot, Color, Awake, DND, Settings) */}
        <div className="flex flex-col gap-2 min-h-0">
          <div className="flex-1 grid grid-cols-2 gap-2 min-h-0">
            <BentoCard
              onClick={onOpenSnap}
              className="px-3 py-2 flex items-center gap-2.5"
            >
              <Monitor className="size-4 text-notch-text flex-none" />
              <div className="min-w-0 leading-tight">
                <div className="text-notch-sm font-semibold truncate">
                  Screenshot
                </div>
                <div className="text-notch-micro text-notch-dim truncate">
                  Pick a region
                </div>
              </div>
            </BentoCard>

            <BentoCard
              onClick={() => {
                const sampleHex = "#4DA3FF";
                void navigator.clipboard?.writeText(sampleHex);
                demoActions.addClipItem({ kind: "color", text: sampleHex });
                demoActions.showToast("Color picked", `${sampleHex} copied to clipboard`, sampleHex);
              }}
              className="px-3 py-2 flex items-center gap-2.5"
            >
              <Pipette className="size-4 text-notch-text flex-none" />
              <div className="min-w-0 leading-tight">
                <div className="text-notch-sm font-semibold truncate">
                  Color
                </div>
                <div className="text-notch-micro text-notch-dim truncate">
                  Pick from screen
                </div>
              </div>
            </BentoCard>
          </div>

          <div className="flex-1 grid grid-cols-3 gap-2 min-h-0">
            <BentoCard
              onClick={() => demoActions.toggleKeepAwake()}
              className={`px-2.5 py-2 flex flex-col justify-between ${
                data.keepAwake
                  ? "bg-notch-blue/20 border-notch-blue"
                  : ""
              }`}
            >
              <Coffee
                className={`size-3.5 ${
                  data.keepAwake
                    ? "text-notch-blue"
                    : "text-notch-dim"
                }`}
              />
              <div className="leading-tight">
                <div className="text-notch-xs font-semibold truncate">Awake</div>
                <div className="text-notch-micro text-notch-dim">
                  {data.keepAwake ? "On" : "Off"}
                </div>
              </div>
            </BentoCard>

            <BentoCard
              onClick={() => demoActions.toggleDnd()}
              className={`px-2.5 py-2 flex flex-col justify-between ${
                data.dnd
                  ? "bg-notch-purple/20 border-notch-purple"
                  : ""
              }`}
            >
              <Minus
                className={`size-3.5 rounded-full border ${
                  data.dnd
                    ? "text-notch-purple border-notch-purple"
                    : "text-notch-dim border-notch-dim"
                }`}
              />
              <div className="leading-tight">
                <div className="text-notch-xs font-semibold truncate">
                  Do not disturb
                </div>
                <div className="text-notch-micro text-notch-dim">
                  {data.dnd ? "On" : "Off"}
                </div>
              </div>
            </BentoCard>

            <BentoCard
              onClick={onOpenSettings}
              className="px-2.5 py-2 flex flex-col justify-between"
            >
              <Settings className="size-3.5 text-notch-dim" />
              <div className="leading-tight">
                <div className="text-notch-xs font-semibold truncate">
                  Settings
                </div>
                <div className="text-notch-micro text-notch-dim truncate">
                  Tonznook
                </div>
              </div>
            </BentoCard>
          </div>
        </div>
      </div>
    </div>
  );
}
