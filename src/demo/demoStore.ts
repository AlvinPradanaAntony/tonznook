import { useSyncExternalStore } from "react";
import { playCompletionChime } from "../audio/focusSound";
import {
  getSettings,
  subscribeSettings,
  updateSettings,
  type ModuleId,
  type TonznookSettings,
} from "../settings/store";
import {
  DEMO_TRACKS,
  createInitialDemoState,
  type DemoBookmark,
  type DemoCalendarEvent,
  type DemoClipItem,
  type DemoNote,
  type DemoNotif,
  type DemoShelfItem,
  type DemoState,
  type DemoTodoItem,
  type DemoTodoRepeat,
  type DemoTrack,
  type TodoPowerAction,
} from "./fixtures";
import { DEMO_PRAYER_TIME_ZONE, getDemoPrayerSchedule } from "./prayerSchedule";
import { nextRepeatDue } from "./nlp";

export type TransientActivityKind =
  | "hud-volume"
  | "hud-brightness"
  | "hud-lock"
  | "hud-lang"
  | "hud-airplane"
  | "hud-switch"
  | "charging"
  | "unplugged"
  | "battery-low"
  | "todo-alert"
  | "toast";

export type CompletionReaction =
  | { kind: "todo"; id: string; todoId: string; doneAt: number }
  | { kind: "countdown"; id: string }
  | { kind: "pomodoro"; id: string; phase: DemoState["pomo"]["phase"] };

export interface TransientActivity {
  kind: TransientActivityKind;
  until: number;
  startedAt?: number;
  lockKey?: "caps" | "num" | "scroll";
  lockOn?: boolean;
  switchLabel?: string;
  switchOn?: boolean;
  switchWarn?: boolean;
  todoId?: string;
  todoText?: string;
  todoDue?: number;
  toastTitle?: string;
  toastSub?: string;
  toastColor?: string;
  toastTimer?: boolean;
  toastTab?: ModuleId;
  toastIcon?: "hourglass-end" | "pomo";
  toastGlowColor?: string;
  toastGlowDelayUntil?: number;
  reaction?: CompletionReaction;
}

export type PomoSubView = "pomodoro" | "timer" | "stopwatch";

export interface ClaudeRequestItem {
  id: string;
  tool: string;
  project: string;
  detail: string;
}

export interface DemoStoreSnapshot {
  data: DemoState;
  speedtestRun: {
    phase: "ping" | "down" | "up";
    mbps: number;
    ping: number | null;
    download: number | null;
  } | null;
  transient: TransientActivity | null;
  claudeRequest: ClaudeRequestItem | null;
  peekUntil: number;
  timerBlinkUntil: number;
  pomoSubView: PomoSubView;
  activeNoteId: string | null;
  lastAnsweredAt: number;
  lastCheerAt: number;
  bannerHoverSince: number | null;
}

const STORAGE_KEY = "tonznook.demo.v1";
const POMO_MODE_STORAGE_KEY = "tonznook.pomoMode";
const POMO_DAY_STORAGE_KEY = "tonznook.pomoDay";
export const DONE_DAY_STORAGE_KEY = "tonznook.fxDoneDay";

function localDayKey(t = Date.now()): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function noteTitleOf(n: Pick<DemoNote, "title" | "body">): string {
  const first = (n.body || "")
    .split("\n")
    .find((l) => l.trim())
    ?.trim();
  return first || n.title?.trim() || "New note";
}

export function getNoteTitle(id: string): string | null {
  const n = snapshot.data.notes.find((x) => x.id === id);
  return n ? noteTitleOf(n) : null;
}

export function completeTodoListItem(
  list: DemoTodoItem[],
  id: string,
  auto = false,
): DemoTodoItem[] {
  const t = list.find((x) => x.id === id);
  if (!t || t.done) return list;
  const now = Date.now();
  const done: DemoTodoItem = {
    ...t,
    done: true,
    doneAt: now,
    ...(auto ? { autoDone: true } : {}),
  };
  delete done.repeat;
  if (!t.repeat) {
    return list.map((x) => (x.id === id ? done : x));
  }
  const next: DemoTodoItem = {
    id: `todo-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    text: t.text,
    done: false,
    created: now,
    repeat: t.repeat,
    due: nextRepeatDue(t.repeat, Math.max(now, t.due || 0)),
    ...(t.priority ? { priority: t.priority } : {}),
    ...(t.lateMin != null ? { lateMin: t.lateMin } : {}),
    ...(t.desc ? { desc: t.desc } : {}),
    ...(t.noteId ? { noteId: t.noteId } : {}),
    ...(t.power ? { power: t.power } : {}),
    ...(t.steps && t.steps.length
      ? { steps: t.steps.map((s) => ({ ...s, done: false })) }
      : {}),
  };
  return [
    next,
    ...list.map((x) => (x.id === id ? { ...done, repeated: true } : x)),
  ];
}

function loadInitialPomoSubView(): PomoSubView {
  if (typeof window === "undefined") return "pomodoro";
  try {
    const v = window.localStorage.getItem(POMO_MODE_STORAGE_KEY);
    if (v === "pomodoro" || v === "timer" || v === "stopwatch") return v;
  } catch {
    // Ignore storage errors.
  }
  return "pomodoro";
}

export function getPomoPhaseMs(
  phase: "work" | "short" | "long",
  settings: TonznookSettings = getSettings(),
): number {
  const mins =
    phase === "work"
      ? settings.pomoWork
      : phase === "short"
        ? settings.pomoShort
        : settings.pomoLong;
  return Math.max(1, mins) * 60_000;
}

export function getPomoRemaining(
  pomo: DemoState["pomo"],
  now = Date.now(),
): number {
  if (pomo.running && pomo.endsAt !== null) {
    return Math.max(0, pomo.endsAt - now);
  }
  return Math.max(0, pomo.remaining);
}

export function getTimerLeft(
  timer: DemoState["timer"],
  now = Date.now(),
): number {
  if (!timer.active) return 0;
  if (timer.running && timer.endsAt !== null) {
    return Math.max(0, timer.endsAt - now);
  }
  return Math.max(0, timer.left);
}

export function getStopwatchElapsed(
  sw: DemoState["stopwatch"],
  now = Date.now(),
): number {
  const base = sw.elapsed || 0;
  if (sw.running && sw.startedAt !== null) {
    return base + Math.max(0, now - sw.startedAt);
  }
  return base;
}

export function formatTimerLen(ms: number): string {
  const totalMin = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) {
    return m > 0 ? `${h} h ${m} min` : `${h} h`;
  }
  return `${m} min`;
}

let sessionSequence = 0;

function createSessionId(): string {
  return `${Date.now()}-${++sessionSequence}`;
}

function loadInitialData(): DemoState {
  const fresh = createInitialDemoState();
  if (typeof window === "undefined") return fresh;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fresh;
    const saved = JSON.parse(raw) as Partial<DemoState>;
    return {
      ...fresh,
      ...saved,
      media: { ...fresh.media, ...(saved.media ?? {}) },
      volume: { ...fresh.volume, ...(saved.volume ?? {}) },
      brightness: { ...fresh.brightness, ...(saved.brightness ?? {}) },
      prayer: fresh.prayer,
      power: { ...fresh.power, ...(saved.power ?? {}) },
      radios: { ...fresh.radios, ...(saved.radios ?? {}) },
      health: { ...fresh.health, ...(saved.health ?? {}) },
      stats: {
        ...fresh.stats,
        ...saved.stats,
        netUploadHistory: saved.stats?.netUploadHistory ?? [],
      },
      pomo: (() => {
        const merged = { ...fresh.pomo, ...(saved.pomo ?? {}) };
        try {
          const today = localDayKey();
          const savedDay = window.localStorage.getItem(POMO_DAY_STORAGE_KEY);
          if (savedDay && savedDay !== today) {
            merged.sessionsToday = 0;
            merged.focusTodayMs = 0;
            merged.cycle = 0;
          }
          window.localStorage.setItem(POMO_DAY_STORAGE_KEY, today);
        } catch {
          // Ignore storage errors.
        }
        if (merged.running && merged.endsAt !== null && merged.endsAt > Date.now()) {
          return { ...merged, sessionId: merged.sessionId ?? createSessionId(), sessionState: "active" };
        }
        if (merged.running) {
          return {
            ...merged,
            sessionId: merged.sessionId ?? createSessionId(),
            sessionState: "waiting",
            running: false,
            remaining: merged.total,
            endsAt: null,
          };
        }
        const sessionState = saved.pomo?.sessionState ??
          (merged.remaining > 0 && merged.remaining < merged.total ? "active" : "idle");
        return {
          ...merged,
          sessionState,
          sessionId: sessionState === "idle" ? null : (merged.sessionId ?? createSessionId()),
          endsAt: null,
        };
      })(),
      timer: (() => {
        const merged = { ...fresh.timer, ...(saved.timer ?? {}) };
        if (merged.active && merged.running && merged.endsAt !== null && merged.endsAt > Date.now()) {
          return { ...merged, sessionId: merged.sessionId ?? createSessionId() };
        }
        if (merged.active && merged.running) {
          return { ...merged, sessionId: null, active: false, running: false, left: 0, endsAt: null };
        }
        return {
          ...merged,
          sessionId: merged.active ? (merged.sessionId ?? createSessionId()) : null,
          running: false,
          endsAt: null,
        };
      })(),
      stopwatch: (() => {
        const merged = { ...fresh.stopwatch, ...(saved.stopwatch ?? {}) };
        const running = merged.running && merged.startedAt !== null;
        const hasSession = running || merged.elapsed > 0 || merged.laps.length > 0;
        return {
          ...merged,
          sessionId: merged.sessionId ?? (hasSession ? createSessionId() : null),
          running,
          startedAt: running ? merged.startedAt : null,
        };
      })(),
      bookmarks: { ...fresh.bookmarks, ...(saved.bookmarks ?? {}) },
      teleprompter: {
        ...fresh.teleprompter,
        ...(saved.teleprompter ?? {}),
        stripOpen: false,
        stripPlaying: false,
      },
      chats: { ...fresh.chats, ...(saved.chats ?? {}), pending: false },
    };
  } catch {
    return fresh;
  }
}

const initialData = loadInitialData();

let snapshot: DemoStoreSnapshot = {
  data: initialData,
  speedtestRun: null,
  transient: null,
  claudeRequest: null,
  peekUntil: 0,
  timerBlinkUntil: 0,
  pomoSubView: loadInitialPomoSubView(),
  activeNoteId: initialData.notes[0]?.id ?? null,
  lastAnsweredAt: 0,
  lastCheerAt: 0,
  bannerHoverSince: null,
};

let restingFlag = false;
let liveNeedsStats = false;
let tickInterval: number | null = null;
let transientTimeout: number | null = null;
let peekTimeout: number | null = null;
let pomoEndTimeout: number | null = null;
let timerEndTimeout: number | null = null;
let lastPomoFocusTickAt: number | null = null;
let speedInterval: number | null = null;
let chatTimeout: number | null = null;

const listeners = new Set<() => void>();

function saveState() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot.data));
  } catch {
    // Ignore storage errors.
  }
}

function emit() {
  for (const l of listeners) {
    l();
  }
}

function stopSpeedtest() {
  if (speedInterval !== null) window.clearInterval(speedInterval);
  speedInterval = null;
  snapshot = { ...snapshot, speedtestRun: null };
}

function updateData(
  updater: (prev: DemoState) => DemoState,
  persist = true,
) {
  snapshot = {
    ...snapshot,
    data: updater(snapshot.data),
  };
  if (persist) saveState();
  syncTicker();
  emit();
}

function scheduleTransientClear(until: number) {
  if (transientTimeout !== null && typeof window !== "undefined") {
    window.clearTimeout(transientTimeout);
    transientTimeout = null;
  }
  if (typeof window === "undefined" || snapshot.bannerHoverSince !== null) return;
  const delay = Math.max(30, until - Date.now() + 30);
  transientTimeout = window.setTimeout(() => {
    transientTimeout = null;
    if (snapshot.bannerHoverSince !== null) return;
    if (snapshot.transient && snapshot.transient.until <= Date.now()) {
      snapshot = { ...snapshot, transient: null };
      emit();
    }
  }, delay);
}

function setTransient(act: TransientActivity | null, durationMs = 2200) {
  if (transientTimeout !== null && typeof window !== "undefined") {
    window.clearTimeout(transientTimeout);
    transientTimeout = null;
  }
  const nextAct = act
    ? { ...act, startedAt: act.startedAt ?? Date.now() }
    : null;
  snapshot = { ...snapshot, transient: nextAct };
  emit();

  if (nextAct) {
    scheduleTransientClear(nextAct.until || Date.now() + durationMs);
  }
}

function completeManualTodo(id: string, showToast: boolean) {
  const existing = snapshot.data.todo.find((item) => item.id === id);
  if (!existing || existing.done || existing.deletedAt) return;
  const todo = completeTodoListItem(snapshot.data.todo, id);
  if (!showToast) {
    updateData((data) => ({ ...data, todo }));
    return;
  }

  const doneAt = todo.find((item) => item.id === id)?.doneAt;
  if (doneAt === undefined) return;
  snapshot = { ...snapshot, data: { ...snapshot.data, todo } };
  saveState();
  syncTicker();
  setTransient({
    kind: "toast",
    toastTitle: existing.repeat ? "Done · next one is set" : "Done",
    toastColor: "#30d158",
    startedAt: doneAt,
    until: doneAt + 1800,
    reaction: { kind: "todo", id: `todo:${id}:${doneAt}`, todoId: id, doneAt },
  });
}

function schedulePeekClear(until: number) {
  if (peekTimeout !== null && typeof window !== "undefined") {
    window.clearTimeout(peekTimeout);
    peekTimeout = null;
  }
  if (typeof window === "undefined" || snapshot.bannerHoverSince !== null) return;
  const delay = Math.max(30, until - Date.now() + 30);
  peekTimeout = window.setTimeout(() => {
    peekTimeout = null;
    if (snapshot.bannerHoverSince !== null) return;
    if (snapshot.peekUntil <= Date.now()) {
      snapshot = { ...snapshot, peekUntil: 0 };
      emit();
    }
  }, delay);
}

function triggerPeek(ms = 2600) {
  const until = Date.now() + ms;
  snapshot = { ...snapshot, peekUntil: until };
  emit();
  schedulePeekClear(until);
}

function needsTick(): boolean {
  if (restingFlag) return false;
  if (typeof document !== "undefined" && document.hidden) return false;
  const d = snapshot.data;
  return (
    (d.media.active && d.media.playing) ||
    d.pomo.running ||
    d.timer.running ||
    d.stopwatch.running ||
    liveNeedsStats
  );
}

function completePomodoroPhase(
  pomo: DemoState["pomo"],
  settings: TonznookSettings,
  dnd: boolean,
  now: number,
): DemoState["pomo"] {
  const finished = pomo.phase;
  const cycles = Math.max(2, settings.pomoCycles);
  const nextCycle = finished === "work" ? pomo.cycle + 1 : pomo.cycle;
  const nextPhase: "work" | "short" | "long" =
    finished === "work"
      ? nextCycle % cycles === 0
        ? "long"
        : "short"
      : "work";
  const nextTotal = getPomoPhaseMs(nextPhase, settings);
  const autoRun =
    nextPhase === "work" ? settings.pomoAutoWork : settings.pomoAutoBreak;

  if (settings.pomoSound && !dnd) {
    playCompletionChime();
  }
  const name = settings.userName.trim();
  const msg =
    finished === "work"
      ? name
        ? `Focus done, ${name}! Take a break`
        : "Focus done! Take a break"
      : name
        ? `Break over, ${name}. Back to focus`
        : "Break over, back to focus";

  snapshot = { ...snapshot, timerBlinkUntil: now + 1850 };
  setTransient(
    {
      kind: "toast",
      toastTitle: msg,
      toastColor: finished === "work" ? "#30d158" : "#ff6b4a",
      toastIcon: "pomo",
      toastTab: "pomodoro",
      reaction: { kind: "pomodoro", id: `pomo:${pomo.endsAt ?? now}:${finished}:${pomo.cycle}`, phase: nextPhase },
      until: now + 6000,
    },
    6000,
  );

  return {
    ...pomo,
    sessionState: autoRun ? "active" : "waiting",
    phase: nextPhase,
    running: autoRun,
    total: nextTotal,
    remaining: nextTotal,
    endsAt: autoRun ? now + nextTotal : null,
    cycle: nextCycle,
    cycles,
    sessionsToday:
      finished === "work" ? pomo.sessionsToday + 1 : pomo.sessionsToday,
  };
}

function completeCountdownTimer(
  timer: DemoState["timer"],
  pomo: DemoState["pomo"],
  settings: TonznookSettings,
  dnd: boolean,
  now: number,
): { timer: DemoState["timer"]; pomo: DemoState["pomo"] } {
  if (settings.pomoSound && !dnd) {
    playCompletionChime();
  }
  snapshot = { ...snapshot, timerBlinkUntil: now + 1850 };
  setTransient(
    {
      kind: "toast",
      toastTitle: "Time's up",
      toastSub: `Timer ${formatTimerLen(timer.total)}`,
      toastColor: "#ff9f0a",
      toastTimer: true,
      toastIcon: "hourglass-end",
      toastTab: "pomodoro",
      toastGlowColor: "#ff9f2e",
      toastGlowDelayUntil: now + 1850,
      reaction: { kind: "countdown", id: `countdown:${timer.endsAt ?? now}` },
      until: now + 30_000,
    },
    30_000,
  );

  let nextPomo = pomo;
  if (settings.timerThenBreak && !pomo.running) {
    const breakMs = getPomoPhaseMs("short", settings);
    nextPomo = {
      ...pomo,
      sessionId: pomo.sessionId ?? createSessionId(),
      sessionState: "active",
      phase: "short",
      running: true,
      total: breakMs,
      remaining: breakMs,
      endsAt: now + breakMs,
    };
  }

  return {
    timer: {
      ...timer,
      sessionId: null,
      active: false,
      running: false,
      left: 0,
      endsAt: null,
    },
    pomo: nextPomo,
  };
}

function syncEndTimeouts() {
  if (typeof window === "undefined") return;
  if (pomoEndTimeout !== null) {
    window.clearTimeout(pomoEndTimeout);
    pomoEndTimeout = null;
  }
  if (timerEndTimeout !== null) {
    window.clearTimeout(timerEndTimeout);
    timerEndTimeout = null;
  }
  const d = snapshot.data;
  if (d.pomo.running && d.pomo.endsAt !== null) {
    const delay = Math.max(20, d.pomo.endsAt - Date.now() + 20);
    pomoEndTimeout = window.setTimeout(() => {
      pomoEndTimeout = null;
      checkTimerCompletions();
    }, delay);
  }
  if (d.timer.active && d.timer.running && d.timer.endsAt !== null) {
    const delay = Math.max(20, d.timer.endsAt - Date.now() + 20);
    timerEndTimeout = window.setTimeout(() => {
      timerEndTimeout = null;
      checkTimerCompletions();
    }, delay);
  }
}

function checkTimerCompletions() {
  const now = Date.now();
  const d = snapshot.data;
  const settings = getSettings();
  let nextPomo = d.pomo;
  let nextTimer = d.timer;
  let changed = false;

  if (d.pomo.running && d.pomo.endsAt !== null && d.pomo.endsAt <= now) {
    if (d.pomo.phase === "work" && lastPomoFocusTickAt !== null) {
      const dt = Math.max(0, Math.min(d.pomo.endsAt - lastPomoFocusTickAt, d.pomo.total));
      nextPomo = { ...nextPomo, focusTodayMs: nextPomo.focusTodayMs + dt };
    }
    lastPomoFocusTickAt = null;
    nextPomo = completePomodoroPhase(nextPomo, settings, d.dnd, now);
    if (nextPomo.running && nextPomo.phase === "work") {
      lastPomoFocusTickAt = now;
    }
    changed = true;
  }

  if (d.timer.active && d.timer.running && d.timer.endsAt !== null && d.timer.endsAt <= now) {
    const res = completeCountdownTimer(nextTimer, nextPomo, settings, d.dnd, now);
    nextTimer = res.timer;
    nextPomo = res.pomo;
    changed = true;
  }

  if (changed) {
    snapshot = {
      ...snapshot,
      data: {
        ...snapshot.data,
        pomo: nextPomo,
        timer: nextTimer,
      },
    };
    saveState();
    syncTicker();
    emit();
  } else {
    syncEndTimeouts();
  }
}

let statsTickCounter = 0;

function onTick() {
  if (!needsTick()) {
    stopTicker();
    return;
  }
  const now = Date.now();
  const d = snapshot.data;
  const settings = getSettings();
  let nextMedia = d.media;
  let nextPomo = d.pomo;
  let nextTimer = d.timer;
  let nextSw = d.stopwatch;
  let nextStats = d.stats;
  let changed = false;

  if (d.media.active && d.media.playing) {
    const track = DEMO_TRACKS[d.media.trackIndex] ?? DEMO_TRACKS[0];
    const nextPos = d.media.position + 1;
    if (nextPos >= track.duration) {
      if (d.media.repeat === "one") {
        nextMedia = { ...d.media, position: 0 };
      } else {
        const nextIdx = (d.media.trackIndex + 1) % DEMO_TRACKS.length;
        nextMedia = { ...d.media, trackIndex: nextIdx, position: 0 };
        triggerPeek(2600);
      }
    } else {
      nextMedia = { ...d.media, position: nextPos };
    }
    changed = true;
  }

  let completedPhaseOrTimer = false;
  if (d.pomo.running) {
    const rem = getPomoRemaining(d.pomo, now);
    const dt =
      lastPomoFocusTickAt !== null
        ? Math.max(0, Math.min(now - lastPomoFocusTickAt, d.pomo.total))
        : 1000;
    lastPomoFocusTickAt = now;

    if (rem === 0) {
      nextPomo = {
        ...d.pomo,
        focusTodayMs:
          d.pomo.phase === "work"
            ? d.pomo.focusTodayMs + dt
            : d.pomo.focusTodayMs,
      };
      nextPomo = completePomodoroPhase(nextPomo, settings, d.dnd, now);
      if (!nextPomo.running) lastPomoFocusTickAt = null;
      completedPhaseOrTimer = true;
    } else {
      nextPomo = {
        ...d.pomo,
        remaining: rem,
        focusTodayMs:
          d.pomo.phase === "work"
            ? d.pomo.focusTodayMs + dt
            : d.pomo.focusTodayMs,
      };
    }
    changed = true;
  } else {
    lastPomoFocusTickAt = null;
  }

  if (d.timer.active && d.timer.running) {
    const left = getTimerLeft(d.timer, now);
    if (left === 0) {
      const res = completeCountdownTimer(d.timer, nextPomo, settings, d.dnd, now);
      nextTimer = res.timer;
      nextPomo = res.pomo;
      completedPhaseOrTimer = true;
    } else {
      nextTimer = { ...d.timer, left };
    }
    changed = true;
  }

  if (d.stopwatch.running) {
    nextSw = { ...d.stopwatch, elapsed: getStopwatchElapsed(d.stopwatch, now), startedAt: now };
    changed = true;
  }

  statsTickCounter++;
  if (liveNeedsStats && statsTickCounter % 2 === 0) {
    const t = now / 3200;
    const cpu = Math.round(18 + 14 * (0.5 + 0.5 * Math.sin(t)));
    const memPct = Math.round(42 + 4 * Math.sin(t * 0.7));
    const rx = Number((4.5 + 8.5 * Math.abs(Math.sin(t * 1.3))).toFixed(1));
    const tx = Number((0.6 + 2.1 * Math.abs(Math.cos(t * 0.9))).toFixed(1));
    const tempC = Math.round(50 + 5 * (0.5 + 0.5 * Math.sin(t * 0.5)));
    nextStats = {
      ...d.stats,
      cpu,
      cpuHistory: [...d.stats.cpuHistory.slice(-9), cpu],
      memPct,
      memUsedGb: Number(((memPct / 100) * d.stats.memTotalGb).toFixed(1)),
      memHistory: [...d.stats.memHistory.slice(-9), memPct],
      rxMbps: rx,
      txMbps: tx,
      netHistory: [...d.stats.netHistory.slice(-9), rx],
      netUploadHistory: [...d.stats.netUploadHistory.slice(-9), tx],
      tempC,
      tempHistory: [...d.stats.tempHistory.slice(-9), tempC],
      fps: Math.round(72 + 5 * Math.sin(t * 1.7)),
    };
    changed = true;
  }

  let nextTodo = d.todo;
  if (statsTickCounter % 15 === 0) {
    const keepMs = Math.max(1, settings.todoTrashDays || 7) * 86_400_000;
    const defaultLate = Math.max(0, settings.todoLateMinutes || 0);
    let todoChanged = false;
    let list = d.todo;
    const purged = list.filter((t) => !t.deletedAt || now - t.deletedAt < keepMs);
    if (purged.length !== list.length) {
      list = purged;
      todoChanged = true;
    }
    const overdueAutoIds = list
      .filter((t) => {
        if (t.done || t.deletedAt || !t.due || t.power) return false;
        const lateMin = t.lateMin != null ? t.lateMin : defaultLate;
        return lateMin > 0 && now - t.due >= lateMin * 60_000;
      })
      .map((t) => t.id);
    if (overdueAutoIds.length > 0) {
      for (const tid of overdueAutoIds) {
        list = completeTodoListItem(list, tid, true);
      }
      todoChanged = true;
    }
    if (todoChanged) {
      nextTodo = list;
      changed = true;
    }
  }

  if (changed) {
    snapshot = {
      ...snapshot,
      data: {
        ...snapshot.data,
        media: nextMedia,
        pomo: nextPomo,
        timer: nextTimer,
        stopwatch: nextSw,
        stats: nextStats,
        todo: nextTodo,
      },
    };
    if (completedPhaseOrTimer || nextTodo !== d.todo || statsTickCounter % 15 === 0) {
      saveState();
    }
    if (completedPhaseOrTimer) {
      syncTicker();
    }
    emit();
  }
}

function stopTicker() {
  if (tickInterval !== null && typeof window !== "undefined") {
    window.clearInterval(tickInterval);
    tickInterval = null;
  }
}

function syncTicker() {
  if (typeof window === "undefined") return;
  syncEndTimeouts();
  if (needsTick()) {
    if (tickInterval === null) {
      tickInterval = window.setInterval(onTick, 1000);
    }
  } else {
    stopTicker();
  }
}

subscribeSettings(() => {
  const nextSettings = getSettings();
  const d = snapshot.data;
  const cycles = Math.max(2, nextSettings.pomoCycles);
  const untouched = !d.pomo.running && d.pomo.remaining === d.pomo.total;
  const targetMs = getPomoPhaseMs(d.pomo.phase, nextSettings);
  if (
    d.pomo.cycles !== cycles ||
    (untouched && d.pomo.total !== targetMs)
  ) {
    updateData((prev) => ({
      ...prev,
      pomo: {
        ...prev.pomo,
        cycles,
        ...(!prev.pomo.running && prev.pomo.remaining === prev.pomo.total
          ? { total: targetMs, remaining: targetMs }
          : {}),
      },
    }));
  }
});

if (typeof window !== "undefined") {
  syncTicker();
}

export function setDemoRuntimeFlags(opts: {
  resting: boolean;
  statsActive: boolean;
}) {
  if (restingFlag !== opts.resting || liveNeedsStats !== opts.statsActive) {
    restingFlag = opts.resting;
    liveNeedsStats = opts.statsActive;
    syncTicker();
  }
}

export function getCurrentTrack(state: DemoState = snapshot.data): DemoTrack {
  return DEMO_TRACKS[state.media.trackIndex] ?? DEMO_TRACKS[0];
}

export interface BuddyRelaySnapshot {
  chats: DemoState["chats"];
  playing: boolean;
  lastAnsweredAt: number;
  lastCheerAt: number;
}

export function getBuddyRelaySnapshot(): BuddyRelaySnapshot {
  return {
    chats: snapshot.data.chats,
    playing: snapshot.data.media.active && snapshot.data.media.playing,
    lastAnsweredAt: snapshot.lastAnsweredAt,
    lastCheerAt: snapshot.lastCheerAt,
  };
}

export function applyBuddyRelaySnapshot(next: BuddyRelaySnapshot) {
  snapshot = {
    ...snapshot,
    lastAnsweredAt: next.lastAnsweredAt,
    lastCheerAt: next.lastCheerAt ?? snapshot.lastCheerAt,
    data: {
      ...snapshot.data,
      chats: next.chats,
      media: {
        ...snapshot.data.media,
        active: next.playing || snapshot.data.media.active,
        playing: next.playing,
      },
    },
  };
  emit();
}

export function getDemoSnapshot(): DemoStoreSnapshot {
  return snapshot;
}

export function subscribeDemoStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useDemoStore(): DemoStoreSnapshot {
  return useSyncExternalStore(
    subscribeDemoStore,
    getDemoSnapshot,
    getDemoSnapshot,
  );
}

function buildSmartReply(prompt: string, d: DemoState): string {
  const q = prompt.toLowerCase();
  if (q.includes("weather") || q.includes("cuaca") || q.includes("bandung")) {
    return `Currently ${d.weather.current.temp}°C in ${d.weather.location.name} (feels like ${d.weather.current.feels}°C, humidity ${d.weather.current.humidity}%).`;
  }
  if (q.includes("todo") || q.includes("task") || q.includes("tugas")) {
    const open = d.todo.filter((t) => !t.done && !t.deletedAt);
    if (!open.length) return "All your tasks are checked off!";
    return `You have ${open.length} open task${open.length > 1 ? "s" : ""}: ${open.map((t) => `"${t.text}"`).join(", ")}.`;
  }
  if (q.includes("prayer") || q.includes("sholat") || q.includes("salat")) {
    const { day, next, tomorrow } = getDemoPrayerSchedule(Date.now());
    const time = new Date(day[next]).toLocaleTimeString([], {
      timeZone: DEMO_PRAYER_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
    });
    return `Next demo prayer in ${d.prayer.place}: ${d.prayer.names[next]} at ${time} WIB ${tomorrow ? "tomorrow" : "today"}.`;
  }
  if (q.includes("schedule") || q.includes("calendar") || q.includes("meeting") || q.includes("jadwal")) {
    const upcoming = d.events.filter((e) => e.end > Date.now()).slice(0, 2);
    if (!upcoming.length) return "Your calendar looks clear for the rest of today.";
    return `Upcoming: ${upcoming.map((e) => `${e.title} (${new Date(e.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})`).join(" · ")}.`;
  }
  const track = getCurrentTrack(d);
  return `Here's a quick snapshot: "${track.title}" by ${track.artist} is ${d.media.playing ? "playing" : "paused"}, you have ${d.todo.filter((t) => !t.done && !t.deletedAt).length} open tasks, and it's ${d.weather.current.temp}°C in ${d.weather.location.name}.`;
}

export const demoActions = {
  // Media
  togglePlay() {
    updateData((d) => ({
      ...d,
      media: { ...d.media, active: true, playing: !d.media.playing },
    }));
  },
  toggleMediaActive() {
    updateData((d) => ({
      ...d,
      media: { ...d.media, active: !d.media.active },
    }));
  },
  nextTrack() {
    updateData((d) => ({
      ...d,
      media: {
        ...d.media,
        active: true,
        playing: true,
        trackIndex: (d.media.trackIndex + 1) % DEMO_TRACKS.length,
        position: 0,
      },
    }));
    triggerPeek(2600);
  },
  prevTrack() {
    updateData((d) => ({
      ...d,
      media: {
        ...d.media,
        active: true,
        playing: true,
        trackIndex:
          (d.media.trackIndex - 1 + DEMO_TRACKS.length) % DEMO_TRACKS.length,
        position: 0,
      },
    }));
    triggerPeek(2600);
  },
  seekTrack(seconds: number) {
    const track = getCurrentTrack();
    const clamped = Math.max(0, Math.min(track.duration, seconds));
    updateData((d) => ({
      ...d,
      media: { ...d.media, position: clamped },
    }));
  },
  startKaraokeDemo(layout?: "inline" | "under") {
    updateSettings({
      positionMode: "anchored",
      mediaEnabled: true,
      liveActivity: true,
      lyricsEnabled: true,
      fxKaraoke: true,
      lyricsLongLines: "widen",
      ...(layout ? { lyricsLayout: layout } : {}),
    });
    updateData((d) => ({
      ...d,
      media: {
        ...d.media,
        active: true,
        playing: true,
        trackIndex: 0,
        position: 39,
      },
    }));
  },
  toggleShuffle() {
    updateData((d) => ({
      ...d,
      media: { ...d.media, shuffle: !d.media.shuffle },
    }));
  },
  cycleRepeat() {
    const order: Array<"off" | "all" | "one"> = ["off", "all", "one"];
    updateData((d) => ({
      ...d,
      media: {
        ...d.media,
        repeat: order[(order.indexOf(d.media.repeat) + 1) % order.length],
      },
    }));
  },
  setAppVolume(level: number) {
    const v = Math.max(0, Math.min(100, Math.round(level)));
    updateData((d) => ({
      ...d,
      media: { ...d.media, appVolume: v, appMuted: v === 0 ? true : false },
    }));
  },
  toggleAppMute() {
    updateData((d) => ({
      ...d,
      media: { ...d.media, appMuted: !d.media.appMuted },
    }));
  },

  // System & HUDs
  setVolume(level: number, showHud = true) {
    const v = Math.max(0, Math.min(100, Math.round(level)));
    updateData((d) => ({
      ...d,
      volume: { ...d.volume, level: v, muted: v === 0 ? d.volume.muted : false },
    }));
    if (showHud) {
      setTransient({ kind: "hud-volume", until: Date.now() + 2000 }, 2000);
    }
  },
  toggleMute(showHud = true) {
    updateData((d) => ({
      ...d,
      volume: { ...d.volume, muted: !d.volume.muted },
    }));
    if (showHud) {
      setTransient({ kind: "hud-volume", until: Date.now() + 2000 }, 2000);
    }
  },
  setOutputDevice(id: string) {
    updateData((d) => {
      const target = d.outputs.find((o) => o.id === id);
      return {
        ...d,
        volume: { ...d.volume, device: target?.name ?? d.volume.device },
        outputs: d.outputs.map((o) => ({ ...o, active: o.id === id })),
      };
    });
  },
  setInputDevice(id: string) {
    updateData((d) => ({
      ...d,
      inputs: d.inputs.map((i) => ({ ...i, active: i.id === id })),
    }));
  },
  setBrightness(level: number, showHud = true) {
    const v = Math.max(5, Math.min(100, Math.round(level)));
    updateData((d) => ({ ...d, brightness: { level: v } }));
    if (showHud) {
      setTransient({ kind: "hud-brightness", until: Date.now() + 2000 }, 2000);
    }
  },
  toggleLockKey(key: "caps" | "num" | "scroll") {
    let nextVal = false;
    updateData((d) => {
      nextVal = !d.lockKeys[key];
      return { ...d, lockKeys: { ...d.lockKeys, [key]: nextVal } };
    });
    setTransient(
      {
        kind: "hud-lock",
        lockKey: key,
        lockOn: nextVal,
        until: Date.now() + 2000,
      },
      2000,
    );
  },
  cycleInputLang() {
    const langs = [
      { code: "ENG", name: "English (United States)", count: 2 },
      { code: "IND", name: "Indonesian", count: 2 },
      { code: "JPN", name: "Japanese (IME)", count: 2 },
    ];
    updateData((d) => {
      const idx = langs.findIndex((l) => l.code === d.inputLang.code);
      return { ...d, inputLang: langs[(idx + 1) % langs.length] };
    });
    setTransient({ kind: "hud-lang", until: Date.now() + 2000 }, 2000);
  },
  toggleRadio(key: "wifi" | "bluetooth" | "airplane") {
    let airplaneOn = false;
    updateData((d) => {
      if (key === "airplane") {
        airplaneOn = !d.radios.airplane;
        return {
          ...d,
          radios: {
            wifi: airplaneOn ? false : true,
            bluetooth: airplaneOn ? false : true,
            airplane: airplaneOn,
          },
        };
      }
      return {
        ...d,
        radios: {
          ...d.radios,
          [key]: !d.radios[key],
          airplane: false,
        },
      };
    });
    if (key === "airplane") {
      setTransient({ kind: "hud-airplane", until: Date.now() + 2200 }, 2200);
    }
  },
  toggleMic() {
    let muted = false;
    updateData((d) => {
      muted = !d.mic.muted;
      return { ...d, mic: { muted } };
    });
    setTransient(
      {
        kind: "hud-switch",
        switchLabel: muted ? "Microphone muted" : "Microphone on",
        switchOn: !muted,
        switchWarn: muted,
        until: Date.now() + 2000,
      },
      2000,
    );
  },
  toggleTouchpad() {
    let enabled = true;
    updateData((d) => {
      enabled = !d.touchpad.enabled;
      return { ...d, touchpad: { enabled } };
    });
    setTransient(
      {
        kind: "hud-switch",
        switchLabel: enabled ? "Touchpad on" : "Touchpad off",
        switchOn: enabled,
        until: Date.now() + 2000,
      },
      2000,
    );
  },
  toggleDarkTheme() {
    updateData((d) => ({ ...d, darkTheme: !d.darkTheme }));
  },
  toggleKeepAwake() {
    updateData((d) => ({ ...d, keepAwake: !d.keepAwake }));
  },
  togglePowerPlug() {
    let plugged = true;
    updateData((d) => {
      plugged = !d.power.pluggedIn;
      return {
        ...d,
        power: { ...d.power, pluggedIn: plugged, charging: plugged },
      };
    });
    setTransient(
      {
        kind: plugged ? "charging" : "unplugged",
        until: Date.now() + 2400,
      },
      2400,
    );
  },
  showToast(title: string, sub?: string, color?: string) {
    setTransient(
      {
        kind: "toast",
        toastTitle: title,
        toastSub: sub,
        toastColor: color,
        until: Date.now() + 2400,
      },
      2400,
    );
  },

  // Pomodoro / Timer / Stopwatch
  setPomoSubView(sub: PomoSubView) {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(POMO_MODE_STORAGE_KEY, sub);
      } catch {
        // Ignore storage errors.
      }
    }
    if (snapshot.pomoSubView !== sub) {
      snapshot = { ...snapshot, pomoSubView: sub };
      emit();
    }
  },
  clearTransient() {
    setTransient(null);
  },
  dismissTimerAlert(addFiveMin: boolean) {
    setTransient(null);
    if (addFiveMin) {
      const d = snapshot.data;
      if (d.timer.active) {
        demoActions.addTimerMs(5 * 60_000);
      } else {
        const ms = 5 * 60_000;
        const now = Date.now();
        updateData((prev) => ({
          ...prev,
          timer: {
            ...prev.timer,
            sessionId: createSessionId(),
            active: true,
            running: true,
            total: ms,
            left: ms,
            endsAt: now + ms,
            last: prev.timer.last || ms,
          },
        }));
      }
    }
  },
  setPomoPhase(phase: "work" | "short" | "long") {
    const s = getSettings();
    const total = getPomoPhaseMs(phase, s);
    lastPomoFocusTickAt = null;
    updateData((d) => ({
      ...d,
      pomo: {
        ...d.pomo,
        sessionState: d.pomo.sessionId === null ? "idle" : "waiting",
        phase,
        running: false,
        total,
        remaining: total,
        endsAt: null,
        cycles: Math.max(2, s.pomoCycles),
      },
    }));
  },
  togglePomo() {
    const now = Date.now();
    updateData((d) => {
      if (d.pomo.running) {
        const rem = getPomoRemaining(d.pomo, now);
        lastPomoFocusTickAt = null;
        return {
          ...d,
          pomo: {
            ...d.pomo,
            running: false,
            remaining: rem,
            endsAt: null,
          },
        };
      }
      const rem = d.pomo.remaining > 0 ? d.pomo.remaining : d.pomo.total;
      lastPomoFocusTickAt = now;
      return {
        ...d,
        pomo: {
          ...d.pomo,
          sessionId: d.pomo.sessionId ?? createSessionId(),
          sessionState: "active",
          running: true,
          remaining: rem,
          endsAt: now + rem,
        },
      };
    });
  },
  resetPomo() {
    const s = getSettings();
    lastPomoFocusTickAt = null;
    updateData((d) => {
      const total = getPomoPhaseMs(d.pomo.phase, s);
      return {
        ...d,
        pomo: {
          ...d.pomo,
          sessionId: null,
          sessionState: "idle",
          running: false,
          total,
          remaining: total,
          endsAt: null,
          cycles: Math.max(2, s.pomoCycles),
        },
      };
    });
  },
  skipPomo() {
    const s = getSettings();
    lastPomoFocusTickAt = null;
    updateData((d) => {
      const cycles = Math.max(2, s.pomoCycles);
      const nextPhase: "work" | "short" | "long" =
        d.pomo.phase === "work"
          ? (d.pomo.cycle + 1) % cycles === 0
            ? "long"
            : "short"
          : "work";
      const total = getPomoPhaseMs(nextPhase, s);
      return {
        ...d,
        pomo: {
          ...d.pomo,
          sessionState: d.pomo.sessionId === null ? "idle" : "waiting",
          phase: nextPhase,
          running: false,
          total,
          remaining: total,
          endsAt: null,
          cycles,
        },
      };
    });
  },
  startTimer(ms: number) {
    const safe = Math.max(1000, ms);
    const now = Date.now();
    if (snapshot.transient?.toastTimer) setTransient(null);
    updateData((d) => ({
      ...d,
      timer: {
        sessionId: createSessionId(),
        active: true,
        running: true,
        total: safe,
        left: safe,
        endsAt: now + safe,
        last: safe,
      },
    }));
  },
  toggleTimer() {
    const now = Date.now();
    updateData((d) => {
      if (!d.timer.active) return d;
      if (d.timer.running) {
        const left = getTimerLeft(d.timer, now);
        return {
          ...d,
          timer: {
            ...d.timer,
            running: false,
            left,
            endsAt: null,
          },
        };
      }
      const left = d.timer.left > 0 ? d.timer.left : d.timer.total;
      return {
        ...d,
        timer: {
          ...d.timer,
          running: true,
          left,
          endsAt: now + left,
        },
      };
    });
  },
  stopTimer() {
    updateData((d) => ({
      ...d,
      timer: {
        ...d.timer,
        sessionId: null,
        active: false,
        running: false,
        left: d.timer.last,
        endsAt: null,
      },
    }));
  },
  addTimerMs(deltaMs: number) {
    const now = Date.now();
    updateData((d) => {
      const curLeft = getTimerLeft(d.timer, now);
      const nextLeft = Math.max(0, curLeft + deltaMs);
      const nextTotal = Math.max(60_000, d.timer.total + deltaMs);
      return {
        ...d,
        timer: {
          ...d.timer,
          left: nextLeft,
          total: nextTotal,
          endsAt: d.timer.running ? now + nextLeft : null,
        },
      };
    });
  },
  toggleStopwatch() {
    const now = Date.now();
    updateData((d) => {
      if (d.stopwatch.running) {
        return {
          ...d,
          stopwatch: {
            ...d.stopwatch,
            running: false,
            elapsed: getStopwatchElapsed(d.stopwatch, now),
            startedAt: null,
          },
        };
      }
      return {
        ...d,
        stopwatch: {
          ...d.stopwatch,
          sessionId: d.stopwatch.sessionId ?? createSessionId(),
          running: true,
          startedAt: now,
        },
      };
    });
  },
  resetStopwatch() {
    updateData((d) => ({
      ...d,
      stopwatch: { sessionId: null, running: false, elapsed: 0, startedAt: null, laps: [] },
    }));
  },
  lapStopwatch() {
    const now = Date.now();
    updateData((d) => {
      if (!d.stopwatch.running) return d;
      const ms = getStopwatchElapsed(d.stopwatch, now);
      return {
        ...d,
        stopwatch: {
          ...d.stopwatch,
          laps: [...d.stopwatch.laps, ms].slice(-99),
        },
      };
    });
  },

  // Shelf & Clipboard
  addShelfItem(item: Omit<DemoShelfItem, "id">) {
    updateData((d) => ({
      ...d,
      shelf: [
        { ...item, id: `shelf-${Date.now()}` },
        ...d.shelf,
      ],
    }));
  },
  removeShelfItem(id: string) {
    updateData((d) => ({
      ...d,
      shelf: d.shelf.filter((i) => i.id !== id),
    }));
  },
  clearShelf() {
    updateData((d) => ({ ...d, shelf: [] }));
  },
  clearShelfSelection(shelfIds: ReadonlySet<string>, clipIds: ReadonlySet<string>) {
    updateData((d) => ({
      ...d,
      shelf: d.shelf.filter((item) => !shelfIds.has(item.id)),
      clips: d.clips.filter((clip) => clip.pinned || !clipIds.has(clip.id)),
    }));
  },
  addClipItem(item: Omit<DemoClipItem, "id" | "at">) {
    updateData((d) => ({
      ...d,
      clips: [
        { ...item, id: `clip-${Date.now()}`, at: Date.now() },
        ...d.clips,
      ],
    }));
  },
  toggleClipPin(id: string) {
    updateData((d) => ({
      ...d,
      clips: d.clips.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)),
    }));
  },
  removeClip(id: string) {
    updateData((d) => ({
      ...d,
      clips: d.clips.filter((c) => c.id !== id),
    }));
  },
  clearClips() {
    updateData((d) => ({
      ...d,
      clips: d.clips.filter((c) => c.pinned),
    }));
  },
  togglePhoneShare() {
    updateData((d) => ({
      ...d,
      phoneShare: { ...d.phoneShare, on: !d.phoneShare.on },
    }));
  },

  // Todo
  addTodo(
    text: string,
    due?: number,
    priority: "normal" | "high" = "normal",
    extra?: {
      repeat?: DemoTodoRepeat;
      lateMin?: number | null;
      power?: TodoPowerAction;
      noteId?: string;
    },
  ) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const item: DemoTodoItem = {
      id: `todo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed,
      done: false,
      created: Date.now(),
      ...(due ? { due } : {}),
      priority,
      ...(extra?.repeat ? { repeat: extra.repeat } : {}),
      ...(extra?.lateMin != null ? { lateMin: extra.lateMin } : {}),
      ...(extra?.power ? { power: extra.power } : {}),
      ...(extra?.noteId ? { noteId: extra.noteId } : {}),
    };
    updateData((d) => ({ ...d, todo: [item, ...d.todo] }));
  },
  toggleTodo(id: string) {
    const target = snapshot.data.todo.find((t) => t.id === id);
    if (!target) return;
    if (!target.done) {
      completeManualTodo(id, getSettings().compactMiddle === "face");
      return;
    }
    updateData((d) => {
      return {
        ...d,
        todo: d.todo.map((t) =>
          t.id === id
            ? { ...t, done: false, doneAt: undefined, autoDone: undefined }
            : t,
        ),
      };
    });
  },
  renameTodo(id: string, text: string) {
    const clean = text.trim();
    if (!clean) return;
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) => (t.id === id ? { ...t, text: clean } : t)),
    }));
  },
  deleteTodo(id: string) {
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.id === id ? { ...t, deletedAt: Date.now() } : t,
      ),
    }));
  },
  restoreTodo(id: string) {
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.id === id ? { ...t, deletedAt: undefined } : t,
      ),
    }));
  },
  purgeTodo(id: string) {
    updateData((d) => ({
      ...d,
      todo: d.todo.filter((t) => t.id !== id),
    }));
  },
  clearCompletedTodos() {
    const now = Date.now();
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.done && !t.deletedAt ? { ...t, deletedAt: now } : t,
      ),
    }));
  },
  emptyTodoTrash() {
    updateData((d) => ({
      ...d,
      todo: d.todo.filter((t) => !t.deletedAt),
    }));
  },
  toggleTodoStep(todoId: string, stepId: string) {
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.id === todoId && t.steps
          ? {
              ...t,
              steps: t.steps.map((s) =>
                s.id === stepId ? { ...s, done: !s.done } : s,
              ),
            }
          : t,
      ),
    }));
  },
  addTodoStep(todoId: string, text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.id === todoId
          ? {
              ...t,
              steps: [
                ...(t.steps ?? []),
                {
                  id: `step-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
                  text: trimmed,
                  done: false,
                },
              ],
            }
          : t,
      ),
    }));
  },
  removeTodoStep(todoId: string, stepId: string) {
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) => {
        if (t.id !== todoId || !t.steps) return t;
        const steps = t.steps.filter((s) => s.id !== stepId);
        return { ...t, steps: steps.length ? steps : undefined };
      }),
    }));
  },
  updateTodoDesc(todoId: string, desc: string) {
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.id === todoId ? { ...t, desc: desc || undefined } : t,
      ),
    }));
  },
  setTodoDue(todoId: string, due?: number) {
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.id === todoId
          ? {
              ...t,
              due,
              repeat: undefined,
              ...(due ? {} : { power: undefined }),
            }
          : t,
      ),
    }));
  },
  setTodoRepeat(todoId: string, repeat: DemoTodoRepeat | null) {
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.id === todoId
          ? repeat
            ? { ...t, repeat, due: nextRepeatDue(repeat) ?? t.due }
            : { ...t, repeat: undefined }
          : t,
      ),
    }));
  },
  setTodoLateMin(todoId: string, lateMin: number | null) {
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.id === todoId
          ? { ...t, lateMin: lateMin == null ? undefined : lateMin }
          : t,
      ),
    }));
  },
  setTodoPower(todoId: string, power: TodoPowerAction | null) {
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.id === todoId
          ? { ...t, power: power ?? undefined }
          : t,
      ),
    }));
  },
  setTodoNote(todoId: string, noteId: string | null) {
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.id === todoId ? { ...t, noteId: noteId ?? undefined } : t,
      ),
    }));
  },
  snoozeTodo(todoId: string, minutes = 10) {
    updateData((d) => ({
      ...d,
      todo: d.todo.map((t) =>
        t.id === todoId ? { ...t, due: Date.now() + minutes * 60_000 } : t,
      ),
    }));
  },
  completeTodoFromBanner(todoId: string) {
    completeManualTodo(todoId, true);
  },
  snoozeTodoFromBanner(todoId: string, minutes = 10) {
    const existing = snapshot.data.todo.find((t) => t.id === todoId);
    if (existing && !existing.done) {
      updateData((d) => ({
        ...d,
        todo: d.todo.map((t) =>
          t.id === todoId ? { ...t, due: Date.now() + minutes * 60_000 } : t,
        ),
      }));
    }
    setTransient(
      {
        kind: "toast",
        toastTitle: `Snoozed for ${minutes} min`,
        toastColor: "#ff9f0a",
        until: Date.now() + 1800,
      },
      1800,
    );
  },

  // Notes
  selectNote(id: string | null) {
    if (snapshot.activeNoteId === id) return;
    snapshot = { ...snapshot, activeNoteId: id };
    emit();
  },
  addNote(title = "New note", body = "") {
    const id = `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const note: DemoNote = { id, title, body, updated: Date.now() };
    snapshot = {
      ...snapshot,
      activeNoteId: id,
      data: { ...snapshot.data, notes: [note, ...snapshot.data.notes] },
    };
    saveState();
    emit();
    return id;
  },
  updateNote(
    id: string,
    patch: Partial<Pick<DemoNote, "title" | "body" | "study">>,
  ) {
    updateData((d) => ({
      ...d,
      notes: d.notes.map((n) =>
        n.id === id
          ? {
              ...n,
              ...patch,
              ...(patch.study ? { study: { ...n.study, ...patch.study } } : {}),
              updated: patch.study && patch.body === undefined && patch.title === undefined
                ? n.updated
                : Date.now(),
            }
          : n,
      ),
    }));
  },
  deleteNote(id: string) {
    const remaining = snapshot.data.notes.filter((n) => n.id !== id);
    snapshot = {
      ...snapshot,
      activeNoteId:
        snapshot.activeNoteId === id
          ? remaining[0]?.id ?? null
          : snapshot.activeNoteId,
      data: { ...snapshot.data, notes: remaining },
    };
    saveState();
    emit();
  },

  // Calendar
  addEvent(ev: Omit<DemoCalendarEvent, "id">) {
    const id = `ev-${Date.now().toString(36)}`;
    updateData((d) => ({
      ...d,
      events: [...d.events, { ...ev, id }],
    }));
    return id;
  },
  updateEvent(id: string, patch: Partial<Omit<DemoCalendarEvent, "id">>) {
    updateData((d) => ({
      ...d,
      events: d.events.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  },
  deleteEvent(id: string) {
    updateData((d) => ({
      ...d,
      events: d.events.filter((e) => e.id !== id),
    }));
  },

  // Health
  addWater(delta: number) {
    updateData((d) => ({
      ...d,
      health: {
        ...d.health,
        today: {
          ...d.health.today,
          water: Math.max(0, d.health.today.water + delta),
        },
      },
    }));
  },
  logBreak() {
    updateData((d) => ({
      ...d,
      health: {
        ...d.health,
        lastBreakAt: Date.now(),
        today: { ...d.health.today, breaks: d.health.today.breaks + 1 },
      },
    }));
    demoActions.showToast("Break logged", "Well done!", "#30d158");
  },
  logMindful(mins = 1) {
    updateData((d) => ({
      ...d,
      health: {
        ...d.health,
        today: { ...d.health.today, mindful: d.health.today.mindful + mins },
      },
    }));
    demoActions.showToast("Mindful minute", "+1 mindful logged", "#bf5af2");
  },

  // Bluetooth & Wi-Fi & Speedtest
  toggleBtDevice(id: string) {
    updateData((d) => ({
      ...d,
      bluetooth: d.bluetooth.map((dev) =>
        dev.id === id ? { ...dev, connected: !dev.connected } : dev,
      ),
    }));
  },
  connectWifi(ssid: string) {
    updateData((d) => ({
      ...d,
      wifiNetworks: d.wifiNetworks.map((w) => ({
        ...w,
        connected: w.ssid === ssid ? !w.connected : false,
      })),
    }));
  },
  forgetWifi(ssid: string) {
    updateData((d) => ({
      ...d,
      wifiNetworks: d.wifiNetworks.map((network) =>
        network.ssid === ssid ? { ...network, connected: false, saved: false } : network,
      ),
    }));
    demoActions.showToast("Network Forgotten", ssid);
  },
  startSpeedtest() {
    if (typeof window === "undefined") return;
    stopSpeedtest();
    const ping = 11 + Math.round(Math.random() * 4);
    const down = Number((138 + Math.random() * 18).toFixed(1));
    const up = Number((44 + Math.random() * 10).toFixed(1));
    const ramp = [0, 0.3, 0.54, 0.72, 0.86, 0.95, 1];
    let sampleIndex = -2;

    snapshot = { ...snapshot, speedtestRun: { phase: "ping", mbps: 0, ping: null, download: null } };
    speedInterval = window.setInterval(() => {
      sampleIndex++;
      if (sampleIndex < 0) return;
      if (sampleIndex >= ramp.length * 2) {
        stopSpeedtest();
        updateData((d) => ({
          ...d,
          speedtest: { ping, down, up, colo: "SIN", updatedAt: Date.now() },
        }));
        return;
      }
      const uploading = sampleIndex >= ramp.length;
      const mbps = Number(((uploading ? up : down) * ramp[sampleIndex % ramp.length]).toFixed(1));
      snapshot = {
        ...snapshot,
        speedtestRun: { phase: uploading ? "up" : "down", mbps, ping, download: uploading ? down : null },
      };
      emit();
    }, 260);
    emit();
  },
  cancelSpeedtest() {
    stopSpeedtest();
    emit();
  },

  // Radio
  playStation(id: string) {
    updateData((d) => ({
      ...d,
      radio: { ...d.radio, stationId: id, playing: true },
    }));
  },
  toggleRadioPlay() {
    updateData((d) => ({
      ...d,
      radio: { ...d.radio, playing: !d.radio.playing },
    }));
  },
  toggleFavStation(id: string) {
    updateData((d) => {
      const exists = d.radio.favs.includes(id);
      return {
        ...d,
        radio: {
          ...d.radio,
          favs: exists
            ? d.radio.favs.filter((f) => f !== id)
            : [...d.radio.favs, id],
        },
      };
    });
  },
  setRadioVolume(volume: number) {
    updateData((d) => ({
      ...d,
      radio: { ...d.radio, volume: Math.max(0, Math.min(100, volume)) },
    }));
  },
  setRadioCountry(country: string) {
    updateData((d) => ({
      ...d,
      radio: { ...d.radio, country },
    }));
  },

  // Bookmarks
  addBookmark(url: string, title: string, cat: string) {
    const trimmedUrl = url.trim().replace(/^<|>$/g, "");
    if (!trimmedUrl || /\s/.test(trimmedUrl)) return { ok: false as const };
    const normalized = /^https?:\/\//i.test(trimmedUrl)
      ? trimmedUrl
      : `https://${trimmedUrl}`;
    let parsed: URL;
    try {
      parsed = new URL(normalized);
      if (!parsed.hostname || !parsed.hostname.includes(".")) {
        return { ok: false as const };
      }
    } catch {
      return { ok: false as const };
    }
    const key = normalized.trim().replace(/\/+$/, "").toLowerCase();
    const existing = snapshot.data.bookmarks.items.find(
      (b) => b.url.trim().replace(/\/+$/, "").toLowerCase() === key,
    );
    if (existing) {
      return { ok: true as const, item: existing, existed: true as const };
    }
    const host = parsed.host.replace(/^www\./, "");
    const rawCat = cat.trim().slice(0, 40);
    const existingCat = snapshot.data.bookmarks.cats.find(
      (c) => c.toLowerCase() === rawCat.toLowerCase(),
    );
    const finalCat = rawCat ? existingCat ?? rawCat : "";
    const item: DemoBookmark = {
      id: `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      url: normalized,
      title: title.trim() || host,
      cat: finalCat,
      created: Date.now(),
    };
    updateData((d) => ({
      ...d,
      bookmarks: {
        cats:
          finalCat && !d.bookmarks.cats.includes(finalCat)
            ? [...d.bookmarks.cats, finalCat]
            : d.bookmarks.cats,
        items: [item, ...d.bookmarks.items],
      },
    }));
    return { ok: true as const, item, existed: false as const };
  },
  updateBookmark(
    id: string,
    patch: { url?: string; title?: string; cat?: string },
  ) {
    updateData((d) => {
      const target = d.bookmarks.items.find((b) => b.id === id);
      if (!target) return d;
      const nextUrl = patch.url
        ? /^https?:\/\//i.test(patch.url.trim())
          ? patch.url.trim()
          : `https://${patch.url.trim()}`
        : target.url;
      let fallbackTitle = nextUrl;
      try {
        fallbackTitle = new URL(nextUrl).host.replace(/^www\./, "");
      } catch {
        // Keep raw fallback.
      }
      const nextTitle =
        patch.title !== undefined
          ? patch.title.trim() || fallbackTitle
          : target.title;
      const rawCat = patch.cat !== undefined ? patch.cat.trim().slice(0, 40) : target.cat;
      const existingCat = d.bookmarks.cats.find(
        (c) => c.toLowerCase() === rawCat.toLowerCase(),
      );
      const nextCat = rawCat ? existingCat ?? rawCat : "";
      const nextCats =
        nextCat && !d.bookmarks.cats.includes(nextCat)
          ? [...d.bookmarks.cats, nextCat]
          : d.bookmarks.cats;
      return {
        ...d,
        bookmarks: {
          cats: nextCats,
          items: d.bookmarks.items.map((b) =>
            b.id === id
              ? { ...b, url: nextUrl, title: nextTitle, cat: nextCat }
              : b,
          ),
        },
      };
    });
  },
  deleteBookmark(id: string) {
    updateData((d) => ({
      ...d,
      bookmarks: {
        ...d.bookmarks,
        items: d.bookmarks.items.filter((b) => b.id !== id),
      },
    }));
  },
  addBookmarkCat(cat: string) {
    const clean = cat.trim().slice(0, 40);
    if (!clean) return "";
    const existing = snapshot.data.bookmarks.cats.find(
      (c) => c.toLowerCase() === clean.toLowerCase(),
    );
    if (existing) return existing;
    updateData((d) => ({
      ...d,
      bookmarks: {
        ...d.bookmarks,
        cats: [...d.bookmarks.cats, clean],
      },
    }));
    return clean;
  },
  renameBookmarkCat(from: string, to: string) {
    const clean = to.trim().slice(0, 40);
    if (!clean || clean === from) return;
    updateData((d) => {
      const other = d.bookmarks.cats.find(
        (c) => c !== from && c.toLowerCase() === clean.toLowerCase(),
      );
      const target = other ?? clean;
      return {
        ...d,
        bookmarks: {
          cats: other
            ? d.bookmarks.cats.filter((c) => c !== from)
            : d.bookmarks.cats.map((c) => (c === from ? target : c)),
          items: d.bookmarks.items.map((b) =>
            b.cat === from ? { ...b, cat: target } : b,
          ),
        },
      };
    });
  },
  deleteBookmarkCat(cat: string) {
    updateData((d) => ({
      ...d,
      bookmarks: {
        cats: d.bookmarks.cats.filter((c) => c !== cat),
        items: d.bookmarks.items.map((b) =>
          b.cat === cat ? { ...b, cat: "" } : b,
        ),
      },
    }));
  },

  // Teleprompter
  selectScript(id: string) {
    updateData((d) => ({
      ...d,
      teleprompter: { ...d.teleprompter, activeId: id },
    }));
  },
  addScript() {
    const id = `script-${Date.now()}`;
    updateData((d) => ({
      ...d,
      teleprompter: {
        ...d.teleprompter,
        activeId: id,
        scripts: [
          {
            id,
            name: `Script ${d.teleprompter.scripts.length + 1}`,
            body: "Write your lines here.\n\n[pause]\n\nUse [cues] in brackets to highlight beats.",
            updated: Date.now(),
          },
          ...d.teleprompter.scripts,
        ],
      },
    }));
  },
  updateScript(id: string, patch: { name?: string; body?: string }) {
    updateData((d) => ({
      ...d,
      teleprompter: {
        ...d.teleprompter,
        scripts: d.teleprompter.scripts.map((s) =>
          s.id === id ? { ...s, ...patch, updated: Date.now() } : s,
        ),
      },
    }));
  },
  deleteScript(id: string) {
    updateData((d) => {
      const remaining = d.teleprompter.scripts.filter((s) => s.id !== id);
      return {
        ...d,
        teleprompter: {
          ...d.teleprompter,
          activeId: remaining[0]?.id ?? "",
          scripts: remaining,
        },
      };
    });
  },
  setTeleStripOpen(open: boolean) {
    updateData(
      (d) => ({
        ...d,
        teleprompter: {
          ...d.teleprompter,
          stripOpen: open,
          stripPlaying: open,
        },
      }),
      false,
    );
  },
  setTeleStripPlaying(playing: boolean) {
    updateData(
      (d) => ({
        ...d,
        teleprompter: { ...d.teleprompter, stripPlaying: playing },
      }),
      false,
    );
  },
  updateTeleConfig(patch: {
    speedWpm?: number;
    fontSize?: number;
    countdownSec?: number;
  }) {
    updateData((d) => ({
      ...d,
      teleprompter: { ...d.teleprompter, ...patch },
    }));
  },

  // AI Chat (shared by ChatView & NotchBuddy bubble)
  sendChatMessage(text: string) {
    const clean = text.trim();
    if (!clean || snapshot.data.chats.pending) return;

    const userMsg = {
      id: `msg-${Date.now()}`,
      role: "user" as const,
      content: clean,
      at: Date.now(),
    };

    updateData((d) => {
      const tid = d.chats.activeThreadId || d.chats.threads[0]?.id;
      return {
        ...d,
        chats: {
          ...d.chats,
          pending: true,
          activeThreadId: tid,
          threads: d.chats.threads.map((th) =>
            th.id === tid
              ? {
                  ...th,
                  title: th.messages.length === 0 ? clean.slice(0, 34) : th.title,
                  updatedAt: Date.now(),
                  messages: [...th.messages, userMsg],
                }
              : th,
          ),
        },
      };
    });

    if (chatTimeout !== null && typeof window !== "undefined") {
      window.clearTimeout(chatTimeout);
    }
    if (typeof window !== "undefined") {
      chatTimeout = window.setTimeout(() => {
        chatTimeout = null;
        const reply = buildSmartReply(clean, snapshot.data);
        const aiMsg = {
          id: `msg-${Date.now()}-ai`,
          role: "assistant" as const,
          content: reply,
          at: Date.now(),
        };
        snapshot = { ...snapshot, lastAnsweredAt: Date.now() };
        updateData((d) => {
          const tid = d.chats.activeThreadId || d.chats.threads[0]?.id;
          return {
            ...d,
            chats: {
              ...d.chats,
              pending: false,
              threads: d.chats.threads.map((th) =>
                th.id === tid
                  ? { ...th, updatedAt: Date.now(), messages: [...th.messages, aiMsg] }
                  : th,
              ),
            },
          };
        });
      }, 650);
    }
  },
  newChatThread() {
    const id = `thread-${Date.now()}`;
    updateData((d) => ({
      ...d,
      chats: {
        ...d.chats,
        activeThreadId: id,
        threads: [
          { id, title: "New chat", updatedAt: Date.now(), messages: [] },
          ...d.chats.threads,
        ],
      },
    }));
  },
  switchChatThread(id: string) {
    updateData((d) => ({
      ...d,
      chats: { ...d.chats, activeThreadId: id },
    }));
  },
  deleteChatThread(id: string) {
    updateData((d) => {
      const remaining = d.chats.threads.filter((th) => th.id !== id);
      const safe = remaining.length
        ? remaining
        : [{ id: `thread-${Date.now()}`, title: "New chat", updatedAt: Date.now(), messages: [] }];
      return {
        ...d,
        chats: {
          ...d.chats,
          activeThreadId:
            d.chats.activeThreadId === id ? safe[0].id : d.chats.activeThreadId,
          threads: safe,
        },
      };
    });
  },

  // Notifications
  triggerDemoNotif(app = "Calendar", title = "Reminder", body = "Your design review starts soon.") {
    const now = Date.now();
    const windowMs = (getSettings().notifSeconds || 10) * 1000;
    const item: DemoNotif = {
      id: `notif-${now}`,
      app,
      title,
      body,
      time: now,
      read: false,
      heldDnd: snapshot.data.dnd,
      bannerUntil: now + windowMs,
    };
    updateData((d) => ({
      ...d,
      notifs: [item, ...d.notifs],
    }));
  },
  setBannerHover(hovering: boolean, minGraceMs = 2000) {
    if (hovering) {
      if (snapshot.bannerHoverSince !== null) return;
      if (transientTimeout !== null && typeof window !== "undefined") {
        window.clearTimeout(transientTimeout);
        transientTimeout = null;
      }
      if (peekTimeout !== null && typeof window !== "undefined") {
        window.clearTimeout(peekTimeout);
        peekTimeout = null;
      }
      snapshot = { ...snapshot, bannerHoverSince: Date.now() };
      emit();
      return;
    }

    const hoverSince = snapshot.bannerHoverSince;
    if (hoverSince === null) return;
    const now = Date.now();
    const elapsed = Math.max(0, now - hoverSince);
    const windowMs = (getSettings().notifSeconds || 10) * 1000;

    let notifsChanged = false;
    const nextNotifs = snapshot.data.notifs.map((n) => {
      if (n.read) return n;
      const baseUntil = n.bannerUntil ?? n.time + windowMs;
      if (baseUntil > hoverSince) {
        notifsChanged = true;
        return {
          ...n,
          bannerUntil: Math.max(baseUntil + elapsed, now + minGraceMs),
        };
      }
      return n;
    });

    const nextTransient =
      snapshot.transient && snapshot.transient.until > hoverSince
        ? {
            ...snapshot.transient,
            until: Math.max(snapshot.transient.until + elapsed, now + minGraceMs),
          }
        : snapshot.transient;

    const nextPeekUntil =
      snapshot.peekUntil > hoverSince
        ? Math.max(snapshot.peekUntil + elapsed, now + minGraceMs)
        : snapshot.peekUntil;

    const nextData = notifsChanged
      ? { ...snapshot.data, notifs: nextNotifs }
      : snapshot.data;

    snapshot = {
      ...snapshot,
      data: nextData,
      transient: nextTransient,
      peekUntil: nextPeekUntil,
      bannerHoverSince: null,
    };
    if (notifsChanged) saveState();
    emit();

    if (nextTransient) {
      scheduleTransientClear(nextTransient.until);
    }
    if (nextPeekUntil > now) {
      schedulePeekClear(nextPeekUntil);
    }
  },
  markNotifRead(id: string) {
    updateData((d) => ({
      ...d,
      notifs: d.notifs.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  },
  markAllNotifsRead() {
    updateData((d) => ({
      ...d,
      notifs: d.notifs.map((n) => ({ ...n, read: true })),
    }));
  },
  dismissNotif(id: string) {
    updateData((d) => ({
      ...d,
      notifs: d.notifs.filter((n) => n.id !== id),
    }));
  },
  clearNotifs() {
    updateData((d) => ({ ...d, notifs: [] }));
  },
  toggleDnd() {
    updateData((d) => ({ ...d, dnd: !d.dnd }));
  },
  toggleQuietPopups() {
    updateData((d) => ({ ...d, quietPopups: !d.quietPopups }));
  },

  // Preview / Demo Scenarios (poni-frontend D.scenario single-window parity)
  triggerChargingToggle() {
    let nextPlugged = true;
    updateData((d) => {
      nextPlugged = !d.power.pluggedIn;
      return {
        ...d,
        power: {
          ...d.power,
          pluggedIn: nextPlugged,
          charging: nextPlugged,
          level: Math.max(28, d.power.level),
        },
      };
    });
    setTransient(
      {
        kind: nextPlugged ? "charging" : "unplugged",
        until: Date.now() + 2400,
      },
      2400,
    );
  },
  triggerBatteryLow() {
    updateData((d) => ({
      ...d,
      power: {
        ...d.power,
        pluggedIn: false,
        charging: false,
        level: 15,
      },
    }));
    setTransient({ kind: "battery-low", until: Date.now() + 2600 }, 2600);
  },
  triggerTodoAlertDemo() {
    const now = Date.now();
    const target =
      snapshot.data.todo.find((t) => t.id === "t1" && !t.deletedAt) ??
      snapshot.data.todo.find((t) => !t.deletedAt) ??
      null;
    const id = target?.id ?? "t1";
    const text = target?.text ?? "Review the new notch animation";

    updateData((d) => ({
      ...d,
      todo: target
        ? d.todo.map((t) =>
            t.id === id ? { ...t, done: false, doneAt: undefined, due: now } : t,
          )
        : [
            {
              id,
              text,
              done: false,
              created: now - 3600_000,
              due: now,
              priority: "high" as const,
            },
            ...d.todo,
          ],
    }));

    setTransient(
      {
        kind: "todo-alert",
        todoId: id,
        todoText: text,
        todoDue: now,
        until: now + 12_000,
      },
      12_000,
    );
  },
  startPomodoroDemo() {
    updateSettings({ liveActivity: true });
    const now = Date.now();
    const s = getSettings();
    const workMs = getPomoPhaseMs("work", s);
    lastPomoFocusTickAt = now;
    updateData((d) => {
      const rem = d.pomo.running ? getPomoRemaining(d.pomo, now) : workMs;
      return {
        ...d,
        pomo: {
          ...d.pomo,
          sessionId: d.pomo.sessionId ?? createSessionId(),
          sessionState: "active",
          phase: "work",
          total: workMs,
          remaining: rem,
          endsAt: now + rem,
          running: true,
        },
      };
    });
    setTransient(
      {
        kind: "toast",
        toastTitle: "Focus started",
        toastSub: `${s.pomoWork}:00 Pomodoro`,
        toastColor: "#ff6b4a",
        toastIcon: "pomo",
        toastTab: "pomodoro",
        until: now + 1800,
      },
      1800,
    );
  },
  startTimerDemo() {
    updateSettings({ liveActivity: true });
    const now = Date.now();
    updateData((d) => ({
      ...d,
      timer: {
        ...d.timer,
        sessionId: createSessionId(),
        active: true,
        running: true,
        total: 60_000,
        left: 60_000,
        endsAt: now + 60_000,
        last: 60_000,
      },
    }));
    setTransient(
      {
        kind: "toast",
        toastTitle: "Timer started",
        toastSub: "1:00 countdown",
        toastColor: "#ff9f0a",
        toastIcon: "hourglass-end",
        toastTab: "pomodoro",
        until: now + 1800,
      },
      1800,
    );
  },
  triggerIdleClockDemo() {
    if (transientTimeout !== null && typeof window !== "undefined") {
      window.clearTimeout(transientTimeout);
      transientTimeout = null;
    }
    if (peekTimeout !== null && typeof window !== "undefined") {
      window.clearTimeout(peekTimeout);
      peekTimeout = null;
    }
    lastPomoFocusTickAt = null;
    snapshot = {
      ...snapshot,
      transient: null,
      claudeRequest: null,
      peekUntil: 0,
      timerBlinkUntil: 0,
    };
    updateData((d) => ({
      ...d,
      media: { ...d.media, active: false, playing: false },
      pomo: { ...d.pomo, running: false, endsAt: null },
      timer: { ...d.timer, sessionId: null, active: false, running: false, endsAt: null },
      stopwatch: { ...d.stopwatch, running: false, startedAt: null },
    }));
  },
  triggerClaudeRequest() {
    snapshot = {
      ...snapshot,
      claudeRequest: {
        id: `claude-${Date.now()}`,
        tool: "Read",
        project: "Tonznook",
        detail: "Read design notes (Demo/Design notes.pdf)",
      },
    };
    emit();
  },
  resolveClaudeRequest(allowed: boolean) {
    const req = snapshot.claudeRequest;
    snapshot = { ...snapshot, claudeRequest: null };
    emit();
    if (req) {
      setTransient(
        {
          kind: "toast",
          toastTitle: allowed ? `Allowed · ${req.tool}` : `Denied · ${req.tool}`,
          toastSub: req.project,
          toastColor: allowed ? "#30d158" : "#ff453a",
          until: Date.now() + 1800,
        },
        1800,
      );
    }
  },
  triggerCheerBuddy() {
    updateSettings({ catEnabled: true });
    snapshot = { ...snapshot, lastAnsweredAt: Date.now() };
    emit();
  },
  triggerDoneDayCheer() {
    snapshot = { ...snapshot, lastCheerAt: Date.now() };
    emit();
  },

  resetDemoData() {
    stopSpeedtest();
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
        window.localStorage.removeItem(DONE_DAY_STORAGE_KEY);
      } catch {
        // Ignore.
      }
    }
    lastPomoFocusTickAt = null;
    const freshData = createInitialDemoState();
    snapshot = {
      data: freshData,
      speedtestRun: null,
      transient: null,
      claudeRequest: null,
      peekUntil: 0,
      timerBlinkUntil: 0,
      pomoSubView: snapshot.pomoSubView,
      activeNoteId: freshData.notes[0]?.id ?? null,
      lastAnsweredAt: 0,
      lastCheerAt: 0,
      bannerHoverSince: null,
    };
    syncTicker();
    emit();
  },
};
