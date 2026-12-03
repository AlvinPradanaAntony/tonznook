import { usePlayback } from "../features/music/Playback";
import type { DemoTrack } from "../demo/fixtures";
import { LYRIC_LEAD_MS, compactLyricSpot, readings, type LyricPiece } from "../features/music/lyrics";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  CLOCK_SCALE,
  computeClockFont,
  computeClockWeights,
} from "../design/looks";
import { COMPACT_CLOCK_DATE_GAP, compactClockUnits, fitCompactClock } from "../design/compactClock";
import {
  demoActions,
  getPomoRemaining,
  getStopwatchElapsed,
  getTimerLeft,
  type ClaudeRequestItem,
  type TransientActivity,
} from "../demo/demoStore";
import type { DemoNotif, DemoState } from "../demo/fixtures";
import { DEMO_PRAYER_TIME_ZONE, getDemoPrayerSchedule } from "../demo/prayerSchedule";
import type { IdleSlotKind, TonznookSettings } from "../settings/store";
import { compactClockBounds, WINDOW_BOUNDS, type NotchMode } from "../shell/geometry";
import { CompactClock } from "./CompactClock";
import { KaraokeLine, getLyricFonts, measureLyricWidth, measureTextWidth } from "./KaraokeText";
import { COMPACT_FACE_WIDTH, Face, FACE_WIDTH, type FaceToast } from "./Face";
import { useFaceReaction } from "./useFaceReaction";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  BellOff,
  Calendar,
  Check,
  Clock,
  Hourglass,
  Keyboard,
  Landmark,
  Mic,
  MicOff,
  Minus,
  Music,
  Pause,
  Plane,
  Play,
  Plug,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sun,
  Thermometer,
  Timer,
  VolumeIcon,
  WeatherIcon,
  Wifi,
  X,
  Zap,
} from "../ui/icons";

export type ResolvedClosedActivity =
  | { kind: "transient"; transient: TransientActivity }
  | { kind: "music" }
  | { kind: "pomodoro" }
  | { kind: "timer" }
  | { kind: "stopwatch" }
  | { kind: "prayer-soon"; name: string; at: number }
  | { kind: "todo-due"; id: string; text: string; due: number }
  | { kind: "event-soon"; title: string; start: number; color: string }
  | { kind: "fps"; fps: number }
  | { kind: "sys" }
  | null;

export function getPersistentActivities(
  settings: TonznookSettings,
  demo: DemoState,
  now: number,
): Exclude<ResolvedClosedActivity, null | { kind: "transient" }>[] {
  if (!settings.liveActivity) return [];
  const list: Exclude<ResolvedClosedActivity, null | { kind: "transient" }>[] = [];

  if (
    settings.mediaEnabled &&
    settings.liveSources.media &&
    demo.media.active
  ) {
    list.push({ kind: "music" });
  }
  if (settings.liveSources.pomodoro && demo.pomo.running) {
    list.push({ kind: "pomodoro" });
  }
  if (settings.liveSources.timer && demo.timer.active && demo.timer.running) {
    list.push({ kind: "timer" });
  }
  if (demo.stopwatch.running) {
    list.push({ kind: "stopwatch" });
  }
  if (settings.prayerEnabled && settings.liveSources.prayer && settings.prayerBefore > 0) {
    const [name, at] = getNextPrayerInfo(demo, now);
    if (at - now <= settings.prayerBefore * 60_000) {
      list.push({ kind: "prayer-soon", name, at });
    }
  }
  if (settings.liveSources.todo) {
    const soonTodo = demo.todo.find(
      (t) =>
        !t.done &&
        !t.deletedAt &&
        t.due &&
        t.due > now - 15 * 60_000 &&
        t.due - now <= 60 * 60_000,
    );
    if (soonTodo && soonTodo.due) {
      list.push({
        kind: "todo-due",
        id: soonTodo.id,
        text: soonTodo.text,
        due: soonTodo.due,
      });
    }
  }
  if (settings.liveSources.calendar) {
    const ev = demo.events.find(
      (e) => !e.allDay && e.start > now && e.start - now <= 30 * 60_000,
    );
    if (ev) {
      list.push({
        kind: "event-soon",
        title: ev.title,
        start: ev.start,
        color: ev.color,
      });
    }
  }
  if (settings.fpsCounter) {
    list.push({ kind: "fps", fps: demo.stats.fps });
  }
  if (settings.liveSources.system) {
    list.push({ kind: "sys" });
  }
  return list;
}

export function resolveClosedActivity(
  settings: TonznookSettings,
  demo: DemoState,
  transient: TransientActivity | null,
  rotIndex: number,
  now: number,
): ResolvedClosedActivity {
  if (transient && transient.until > now) {
    return { kind: "transient", transient };
  }
  const list = getPersistentActivities(settings, demo, now);
  if (list.length === 0) return null;
  return list[rotIndex % list.length];
}

function fmtMmSs(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

function fmtTime(ts: number, h24: boolean, timeZone?: string): string {
  return new Date(ts).toLocaleTimeString([], {
    timeZone,
    hour: h24 ? "2-digit" : "numeric",
    minute: "2-digit",
    hour12: !h24,
  });
}

function getAiTopSessionPct(demo: DemoState, now: number): number | null {
  const rows = [
    demo.aiUsage?.claude?.rows?.find((r) => r.kind === "session"),
    demo.aiUsage?.codex?.rows?.find((r) => r.kind === "session"),
  ].filter(Boolean) as Array<{ pct: number; resetsAt?: number }>;
  if (rows.length === 0) return null;
  const pcts = rows.map((r) => (r.resetsAt && r.resetsAt <= now ? 0 : r.pct));
  return Math.max(...pcts);
}

export function getActiveNotifsForStack(
  settings: TonznookSettings,
  demo: DemoState,
  now: number,
  bannerHoverSince: number | null = null,
): DemoNotif[] {
  if (!settings.notifEnabled) return [];
  if (settings.notifFollowDnd && demo.dnd) return [];
  const windowMs = (settings.notifSeconds || 10) * 1000;
  const effectiveNow = bannerHoverSince ?? now;
  const active = demo.notifs.filter((n) => {
    if (n.read) return false;
    const until = n.bannerUntil ?? n.time + windowMs;
    return until > effectiveNow;
  });
  return settings.fxNotifStack ? active : active.slice(0, 2);
}

export interface ClosedLayoutMetrics {
  closedContentWidth: number;
  closedRowHeight: number;
  styledClock: boolean;
  clockDateTextWidth: number;
  extraClosedHeight: number;
  activeActivity: ResolvedClosedActivity;
  activeLyric: string | null;
  activePieces?: readonly LyricPiece[];
  lyricFallback: readonly string[];
  stripHeight: number;
  underAvail: number;
  activeLyricIndex: number;
  activeLyricStartMs: number;
  activeLyricNextMs: number;
  closedSideWidth: number;
  markPad: number;
  lyrSide: number;
  inlineAvail: number;
  lyricsTwo: boolean;
  inlineLyricsActive: boolean;
  trackPeekActive: boolean;
  peekVisible: boolean;
  roomy: boolean;
  stackedNotifs: DemoNotif[];
  faceEnabled: boolean;
  middle: "face" | "time" | null;
  faceToast: FaceToast | null;
}

const CAPS_ROOM = 18;
const AI_MARK_ROOM = 18;
const MIDDLE_CLEARANCE = 10;
const lineWidthCache = new Map<string, number>();

function normalizeDigits(text: string): string {
  return text.replace(/\d+/g, (d) => "0".repeat(Math.max(2, d.length)));
}

function measureSingleLineCached(text: string, font: string): number {
  if (!text) return 0;
  const key = `${font}|${text}`;
  let w = lineWidthCache.get(key);
  if (w === undefined) {
    w = measureTextWidth([text], font);
    if (lineWidthCache.size > 128) lineWidthCache.clear();
    lineWidthCache.set(key, w);
  }
  return w;
}

function LyricFallback({
  lines,
  fontSize,
  maxWidth,
  visible = true,
}: {
  lines: readonly string[];
  fontSize: number;
  maxWidth: number;
  visible?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const count = lines.length;

  useEffect(() => {
    if (!visible || count < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), 15_000);
    return () => window.clearInterval(timer);
  }, [count, visible]);

  return (
    <span
      data-lyric-fallback
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] text-center font-medium tabular-nums text-notch-dim"
      style={{ fontSize, maxWidth }}
    >
      {lines.map((line, i) => {
        const current = i === index % count;
        return (
          <span
            key={i}
            dir="auto"
            aria-hidden={!current}
            className={`bidi-plain col-start-1 row-start-1 truncate transition-opacity duration-300 motion-reduce:transition-none ${
              current ? "opacity-100" : "opacity-0"
            }`}
          >
            {line}
          </span>
        );
      })}
    </span>
  );
}

function estimateActivityReach(
  act: Exclude<ResolvedClosedActivity, null>,
  settings: TonznookSettings,
  mode: NotchMode,
): number {
  switch (act.kind) {
    case "music": {
      const showControls =
        mode === "peek" && settings.hoverMediaControls && !settings.openOnHover;
      const rightW = showControls
        ? 70
        : settings.visualizer
          ? settings.visualizerStyle === "spectrum"
            ? 30
            : 22
          : 14;
      return Math.max(22, rightW);
    }
    case "pomodoro":
      return 64;
    case "timer":
      return 64;
    case "stopwatch":
      return 84;
    case "prayer-soon":
      return Math.max(
        52,
        Math.ceil(measureSingleLineCached(act.name, "600 11.5px")) + 22,
      );
    case "todo-due": {
      const textW = Math.min(
        110,
        Math.ceil(measureSingleLineCached(act.text, "600 11.5px")),
      );
      return Math.max(textW + 22, 92);
    }
    case "event-soon": {
      const textW = Math.min(
        96,
        Math.ceil(measureSingleLineCached(act.title, "600 11.5px")),
      );
      return Math.max(textW + 22, 48);
    }
    case "fps":
      return 76;
    case "sys":
      return 112;
    default:
      return 64;
  }
}

function getBaseActivitySide(
  act: Exclude<ResolvedClosedActivity, null>,
  settings: TonznookSettings,
  demo: DemoState,
  mode: NotchMode,
  now: number,
  faceCompletion: boolean,
): number {
  switch (act.kind) {
    case "music": {
      const showControls =
        mode === "peek" && settings.hoverMediaControls && !settings.openOnHover;
      return showControls ? 84 : 44;
    }
    case "transient": {
      const tr = act.transient;
      switch (tr.kind) {
        case "hud-volume":
        case "hud-brightness":
        case "hud-lock":
          return settings.hudStyle === "panel" ? 34 : 104;
        case "hud-airplane":
          return settings.hudStyle === "panel" ? 34 : 128;
        case "hud-switch":
          return settings.hudStyle === "panel" ? 34 : 112;
        case "hud-lang": {
          if (settings.hudStyle === "panel") return 34;
          const need =
            Math.ceil(measureSingleLineCached(demo.inputLang.name, "600 12px")) +
            25 +
            34 +
            24;
          return Math.max(
            112,
            Math.min(210, Math.ceil((need - settings.notchWidth) / 2)),
          );
        }
        case "charging":
        case "unplugged":
        case "battery-low":
          return 84;
        case "todo-alert":
          return 110 + 24 + 24;
        case "toast": {
          const titleW = Math.ceil(
            measureSingleLineCached(tr.toastTitle ?? "", "600 11.5px"),
          );
          const subW = tr.toastSub
            ? Math.ceil(measureSingleLineCached(tr.toastSub, "500 11px"))
            : 0;
          const timerBtnsW = tr.toastTimer
            ? Math.ceil(
                measureSingleLineCached("+5 min", "600 11px") +
                  measureSingleLineCached("Done", "600 11px"),
              ) + 52
            : 0;
          if (faceCompletion) return timerBtnsW;
          return Math.max(
            tr.toastTimer ? 150 : 120,
            Math.min(240, Math.max(titleW + 28, subW + timerBtnsW + 16)),
          );
        }
        default:
          return 60;
      }
    }
    case "event-soon":
      return 120;
    case "pomodoro":
      return 74;
    case "stopwatch":
      return 78;
    case "timer":
      return 74;
    case "fps": {
      const need = 58 + 76 + 28;
      return Math.max(80, Math.ceil((need - settings.notchWidth) / 20) * 10);
    }
    case "sys": {
      const need = 112 + 92 + 28;
      return Math.max(90, Math.ceil((need - settings.notchWidth) / 20) * 10);
    }
    case "todo-due": {
      const snoozable = act.due <= now;
      const tickable = act.due - now <= 60 * 60_000;
      return 110 + (tickable ? 24 : 0) + (snoozable ? 24 : 0);
    }
    case "prayer-soon":
      return 84;
    default:
      return 60;
  }
}

export function computeClosedLayoutMetrics(opts: {
  track: DemoTrack;
  lyricPositionMs: number;
  holdPausedLyric: boolean;
  settings: TonznookSettings;
  demo: DemoState;
  transient: TransientActivity | null;
  claudeRequest?: ClaudeRequestItem | null;
  peekUntil: number;
  rotIndex: number;
  mode: NotchMode;
  tucked: boolean;
  hidden?: boolean;
  now: number;
  bannerHoverSince?: number | null;
}): ClosedLayoutMetrics {
  const {
    track,
    lyricPositionMs,
    holdPausedLyric,
    settings,
    demo,
    transient,
    claudeRequest = null,
    peekUntil,
    rotIndex,
    mode,
    tucked,
    hidden = false,
    now,
    bannerHoverSince = null,
  } = opts;

  const activeActivity = resolveClosedActivity(
    settings,
    demo,
    transient,
    rotIndex,
    now,
  );


  const lyricSpot = settings.lyricsEnabled && demo.media.active && track.duration > 0.5 &&
    lyricPositionMs < track.duration * 1000 && (demo.media.playing || holdPausedLyric)
    ? compactLyricSpot(track.lyrics, lyricPositionMs + LYRIC_LEAD_MS)
    : null;
  const activeLyricIndex = lyricSpot?.index ?? -1;
  const curLine = lyricSpot ? track.lyrics[lyricSpot.index] : null;
  const activeLyric = curLine?.text ?? null;
  const activeLyricStartMs = curLine?.timeMs ?? 0;
  const activeLyricNextMs = lyricSpot?.nextMs ?? track.duration * 1000;

  // Mirrors poni-frontend: sneakPeek and lyricsUnder both render in the `#peek` strip under the closed notch.
  const trackPeekActive =
    !tucked &&
    mode !== "open" &&
    settings.sneakPeek &&
    demo.media.active &&
    now < peekUntil &&
    Boolean(track.title);

  const lyricsUnder =
    !tucked &&
    mode !== "open" &&
    Boolean(activeLyric) &&
    settings.lyricsLayout === "under";

  const peekVisible = trackPeekActive || lyricsUnder;

  const stackedNotifs =
    tucked || mode === "open"
      ? []
      : getActiveNotifsForStack(settings, demo, now, bannerHoverSince);

  const showCapsMark =
    settings.capsLockMark &&
    demo.lockKeys.caps &&
    activeActivity?.kind !== "transient";
  const aiTopPct =
    settings.aiUsageMark && activeActivity?.kind !== "transient"
      ? getAiTopSessionPct(demo, now)
      : null;
  const aiRoom = aiTopPct !== null ? AI_MARK_ROOM : 0;
  const marksLeftRoom = (showCapsMark ? CAPS_ROOM : 0) + aiRoom;

  const lf = getLyricFonts(settings);
  const inlineLyricsActive =
    activeActivity?.kind === "music" &&
    Boolean(activeLyric) &&
    settings.lyricsLayout === "inline" && !trackPeekActive;
  const faceEnabled =
    settings.compactMiddle === "face" && mode === "closed" && !tucked && !hidden;
  const toast = activeActivity?.kind === "transient" ? activeActivity.transient : null;
  const faceToast = faceEnabled && toast?.kind === "toast" && toast.reaction &&
    toast.startedAt !== undefined
    ? {
        reaction: toast.reaction,
        title: [toast.toastTitle ?? "Completed", toast.toastSub].filter(Boolean).join(". "),
        startedAt: toast.startedAt,
        until: toast.reaction.kind === "todo" ? toast.until : Math.min(toast.until, toast.startedAt + 1650),
      }
    : null;
  const activeFaceToast = faceToast && faceToast.until > now ? faceToast : null;
  const faceCompletion = activeFaceToast !== null && activeFaceToast.reaction.kind !== "pomodoro";
  const activePieces = readings(curLine, settings.lyricsPronunciation);
  const lyricFallback = (inlineLyricsActive || lyricsUnder) && settings.lyricsPronunciation && !activePieces
    ? [
        fmtTime(now, settings.clock24h),
        [track.artist.trim(), track.title.trim()].filter(Boolean).join(" - "),
      ].filter(Boolean)
    : [];
  const hasSecondLine = Boolean(activePieces || lyricFallback.length);
  const lyricsTwo = inlineLyricsActive && hasSecondLine;
  const fallbackWidth = Math.max(0, ...lyricFallback.map((text, index) =>
    measureSingleLineCached(index === 0 ? normalizeDigits(text) : text, lf.fs),
  ));
  const stripHeight = !trackPeekActive && lyricsUnder
    ? Math.max(24, Math.ceil((lf.one + (hasSecondLine ? lf.sub : 0)) * 1.34) + 6)
    : 24;

  const ch = settings.notchHeight || 32;
  const closedRowHeight = lyricsTwo
    ? Math.max(ch + 12, 42, Math.ceil((lf.two + lf.sub) * 1.34) + 6)
    : inlineLyricsActive
      ? Math.max(ch, Math.ceil(lf.one * 1.34) + 4)
      : ch;

  // Mirrors poni-frontend `closedSide(act)`
  const baseSide = activeActivity
    ? getBaseActivitySide(activeActivity, settings, demo, mode, now, faceCompletion)
    : Math.max(
        measureIdleSlotWidth(settings.idleLeft, settings, demo, now),
        measureIdleSlotWidth(settings.idleRight, settings, demo, now),
      );
  const markPad = baseSide > 0 ? marksLeftRoom : 0;
  const closedSideWidth = baseSide + markPad;

  // Mirrors poni-frontend `roomy`: long event/task titles take the middle instead of the clock
  const roomy =
    activeActivity?.kind === "event-soon"
      ? measureSingleLineCached(activeActivity.title, "600 11.5px") > 96
      : activeActivity?.kind === "todo-due"
        ? measureSingleLineCached(activeActivity.text, "600 11.5px") > 110
        : activeActivity?.kind === "transient" &&
            activeActivity.transient.kind === "todo-alert"
          ? measureSingleLineCached(
              activeActivity.transient.todoText ?? "Task due",
              "600 11.5px",
            ) > 110
          : false;
  const canShowMiddle =
    mode !== "open" && !tucked && !hidden && !inlineLyricsActive &&
    activeActivity?.kind !== "transient" && activeActivity?.kind !== "sys" &&
    (!activeActivity || (settings.clockWithActivities && !roomy));
  const middle =
    canShowMiddle && (settings.compactMiddle === "face" || settings.idleClock !== "off")
      ? settings.compactMiddle
      : null;

  const styledClock = middle === "time" && settings.compactClockStyle !== "standard";

  // Mirrors poni-frontend `closedMid(act, side)` + `clockBeside(act, side, mode)`
  const clockMode = settings.idleClock || "time";
  const clockFs = computeClockFont(settings.notchHeight, settings.clockSize);
  const clockWt = computeClockWeights(settings.clockBold);
  const timeNorm = normalizeDigits(fmtTime(now, settings.clock24h));
  const dayNorm =
    clockMode === "date"
      ? normalizeDigits(
          new Date(now).toLocaleDateString([], {
            weekday: "short",
            day: "numeric",
          }),
        )
      : "";
  const dayTextWidth = dayNorm
    ? measureSingleLineCached(dayNorm, `${clockWt.day} ${clockFs}px`)
    : 0;
  const dayW = dayNorm ? dayTextWidth + COMPACT_CLOCK_DATE_GAP : 0;
  const clockW =
    clockMode !== "off"
      ? Math.ceil(dayW + measureSingleLineCached(timeNorm, `${clockWt.time} ${clockFs}px`))
      : 0;

  let closedMid = settings.notchWidth;
  if (middle && !styledClock) {
    const middleWidth = middle === "face" ? FACE_WIDTH : clockW;
    if (activeActivity) {
      if ((CLOCK_SCALE[settings.clockSize] ?? 1) > 1) {
        const padBase = activeActivity.kind === "music" ? 13 : 10;
        const reach =
          padBase +
          markPad +
          estimateActivityReach(activeActivity, settings, mode);
        const beside = middleWidth + 2 * (MIDDLE_CLEARANCE + reach - closedSideWidth);
        closedMid = Math.max(settings.notchWidth, beside);
      }
    } else {
      const need = middleWidth + (closedSideWidth > 0 ? 40 : 24);
      closedMid = Math.max(
        settings.notchWidth,
        need + (closedSideWidth === 0 ? marksLeftRoom * 2 : 0),
      );
    }
  }
  if (activeFaceToast) {
    closedMid = Math.max(closedMid, FACE_WIDTH + 4 * MIDDLE_CLEARANCE);
  }

  let width = closedMid + closedSideWidth * 2;
  const lyrSide = closedSideWidth + 8;

  if (inlineLyricsActive && activeLyric) {
    const font = lyricsTwo ? lf.f2 : lf.f1;
    const maxMainW = measureLyricWidth(activeLyric, activePieces, font, lf.fs);
    const inlineMaxW = Math.max(maxMainW, fallbackWidth);
    const textW =
      settings.lyricsLongLines === "scroll"
        ? Math.min(inlineMaxW, settings.notchWidth + 120)
        : inlineMaxW;
    width = Math.max(
      width,
      Math.min(
        Math.ceil(textW) + lyrSide * 2 + 4,
        settings.notchWidth + 340,
        WINDOW_BOUNDS.MAX_NOTCH_W - 40,
      ),
    );
  }

  const textLimit = settings.lyricsLongLines === "scroll"
    ? settings.notchWidth + 120
    : Infinity;
  if (lyricsUnder && !trackPeekActive && activeLyric) {
    const textWidth = Math.max(
      measureLyricWidth(activeLyric, activePieces, lf.f1, lf.fs),
      fallbackWidth,
    );
    width = Math.max(width, Math.min(
      Math.ceil(Math.min(textWidth, textLimit)) + 50,
      settings.notchWidth + 300,
      WINDOW_BOUNDS.MAX_NOTCH_W,
    ));
  }

  if (
    activeActivity?.kind === "transient" &&
    settings.hudStyle === "panel" &&
    (activeActivity.transient.kind === "hud-volume" ||
      activeActivity.transient.kind === "hud-brightness")
  ) {
    width = Math.max(width, settings.notchWidth + 140);
  }

  if (claudeRequest && !tucked && mode !== "open") {
    width = Math.max(width, settings.notchWidth + 240);
  }
  if (stackedNotifs.length > 0) {
    width = Math.max(width, settings.notchWidth + 150);
  }

  let extraH = 0;
  if (
    activeActivity?.kind === "transient" &&
    settings.hudStyle === "panel" &&
    (activeActivity.transient.kind === "hud-volume" ||
      activeActivity.transient.kind === "hud-brightness")
  ) {
    extraH += 34;
  }
  if (peekVisible) extraH += stripHeight;
  if (claudeRequest && !tucked && mode !== "open") {
    extraH += 98;
  }
  if (stackedNotifs.length > 0) {
    if (settings.fxNotifStack) {
      const visibleCount = Math.min(stackedNotifs.length, 3);
      extraH +=
        4 +
        62 +
        (visibleCount - 1) * 12 +
        (stackedNotifs.length > 3 ? 20 : 0) +
        6;
    } else {
      extraH += stackedNotifs.length * 68 + 6;
    }
  }

  let rowHeight = closedRowHeight;
  if (styledClock) {
    const units = compactClockUnits(settings.compactClockStyle, settings.clock24h);
    const padX = (activeActivity?.kind === "music" ? 13 : 10) + markPad;
    const sideReach = activeActivity
      ? estimateActivityReach(activeActivity, settings, mode)
      : baseSide;
    const roomForSides = 2 * (Math.max(padX + sideReach, 9 + marksLeftRoom) + MIDDLE_CLEARANCE);
    const bounds = compactClockBounds(settings);
    width = Math.min(bounds.width, Math.max(width, Math.ceil(roomForSides + dayW + units.width * clockFs)));
    rowHeight = Math.min(
      Math.max(0, bounds.height - extraH),
      Math.max(closedRowHeight, Math.ceil(units.height * clockFs) + 10),
    );
  }

  const inlineAvail = Math.max(0, Math.min(width - lyrSide * 2, textLimit));
  const underAvail = Math.max(0, Math.min(width - 50, textLimit));

  return {
    closedContentWidth: width,
    activePieces,
    lyricFallback,
    stripHeight,
    underAvail,
    closedRowHeight: rowHeight,
    styledClock,
    clockDateTextWidth: dayTextWidth,
    extraClosedHeight: extraH,
    activeActivity,
    activeLyric,
    activeLyricIndex,
    activeLyricStartMs,
    activeLyricNextMs,
    closedSideWidth,
    markPad,
    lyrSide,
    inlineAvail,
    lyricsTwo,
    inlineLyricsActive,
    trackPeekActive,
    peekVisible,
    roomy,
    stackedNotifs,
    faceEnabled,
    middle,
    faceToast: activeFaceToast,
  };
}

/**
 * Mirrors poni-frontend `notch.js` hover auto-open guard:
 * blocks `openOnHover` whenever compact UI has interactive cards, notifications,
 * tickable actions, or teleprompter controls (or is tucked).
 */
export function hasInteractiveClosedActivity(opts: {
  metrics: ClosedLayoutMetrics;
  claudeRequest: ClaudeRequestItem | null;
  teleprompterStripOpen: boolean;
  tucked: boolean;
  now: number;
}): boolean {
  const { metrics, claudeRequest, teleprompterStripOpen, tucked, now } = opts;
  if (tucked) return true;
  if (metrics.stackedNotifs.length > 0) return true;
  if (claudeRequest !== null) return true;
  if (teleprompterStripOpen) return true;
  const act = metrics.activeActivity;
  if (!act) return false;
  if (act.kind === "todo-due") {
    return act.due - now <= 60 * 60_000;
  }
  if (act.kind === "transient") {
    return (
      act.transient.kind === "todo-alert" ||
      act.transient.kind === "battery-low" ||
      act.transient.kind === "toast"
    );
  }
  return false;
}

function getTodoDueDisplay(
  due: number,
  isAlert: boolean,
  now: number,
  h24: boolean,
): { text: string; color: string } {
  if (isAlert) return { text: "Now", color: "#ff9f0a" };
  const left = due - now;
  if (Math.abs(left) <= 60_000) return { text: "Now", color: "#ff9f0a" };
  if (left < 0) {
    return {
      text: `${Math.max(1, Math.round(-left / 60_000))}m late`,
      color: "#ff453a",
    };
  }
  return {
    text: left < 3_600_000 ? fmtMmSs(left) : fmtTime(due, h24),
    color: "#ff9f0a",
  };
}

function renderTodoClosedNodes(opts: {
  id: string;
  text: string;
  due: number;
  isAlert: boolean;
  roomy: boolean;
  now: number;
  clock24h: boolean;
}): { left: ReactNode; right: ReactNode } {
  const { id, text, due, isAlert, roomy, now, clock24h } = opts;
  const d = getTodoDueDisplay(due, isAlert, now, clock24h);
  const iconColor = d.color === "#ff453a" ? "#ff453a" : "#ff9f0a";
  const snoozable = isAlert || due <= now;
  const tickable = isAlert || due - now <= 60 * 60_000;

  return {
    left: (
      <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full text-[11.5px] font-semibold">
        <Clock className="size-3.5 flex-none" style={{ color: iconColor }} />
        <span className={`truncate ${roomy ? "" : "max-w-[110px]"}`}>{text}</span>
      </span>
    ),
    right: (
      <span
        className="mini-ctl todo-acts inline-flex items-center gap-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        <span
          className="text-[11px] font-semibold tabular-nums whitespace-nowrap"
          style={{ color: d.color }}
        >
          {d.text}
        </span>
        {snoozable && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              demoActions.snoozeTodoFromBanner(id, 10);
            }}
            title="Snooze 10 min"
            className="size-[22px] rounded-notch-control bg-notch-orange/16 hover:bg-notch-orange/30 text-notch-orange grid place-items-center transition-colors"
          >
            <BellOff className="size-3" />
          </button>
        )}
        {tickable && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              demoActions.completeTodoFromBanner(id);
            }}
            title="Mark as done"
            className="size-[22px] rounded-notch-control bg-notch-green/16 hover:bg-notch-green/30 text-notch-green grid place-items-center transition-colors"
          >
            <Check className="size-3" />
          </button>
        )}
      </span>
    ),
  };
}

function getNextPrayerInfo(
  demo: DemoState,
  now: number,
): [string, number] {
  const { day, next } = getDemoPrayerSchedule(now);
  return [demo.prayer.names[next], day[next]];
}

function getWorldClockDisplay(
  settings: TonznookSettings,
  now: number,
): { name: string; time: string } | null {
  const place = settings.worldClocks[0];
  if (!place) return null;
  const time = new Date(now).toLocaleTimeString([], {
    timeZone: place.tz,
    hour: settings.clock24h ? "2-digit" : "numeric",
    minute: "2-digit",
    hour12: !settings.clock24h,
  });
  return { name: place.name, time };
}

function measureIdleSlotWidth(
  kind: IdleSlotKind,
  settings: TonznookSettings,
  demo: DemoState,
  now: number,
): number {
  switch (kind) {
    case "off":
      return 0;
    case "time":
      return Math.ceil(
        measureSingleLineCached(
          normalizeDigits(fmtTime(now, settings.clock24h)),
          "600 11.5px",
        ),
      );
    case "date":
      return Math.ceil(
        measureSingleLineCached(
          normalizeDigits(
            new Date(now).toLocaleDateString([], {
              weekday: "short",
              day: "numeric",
            }),
          ),
          "600 11px",
        ),
      );
    case "weather": {
      const disp =
        settings.weatherUnit === "fahrenheit"
          ? Math.round((demo.weather.current.temp * 9) / 5 + 32)
          : Math.round(demo.weather.current.temp);
      return (
        18 +
        Math.ceil(
          measureSingleLineCached(
            normalizeDigits(`${disp}°`),
            "600 11.5px",
          ),
        )
      );
    }
    case "battery":
      return (
        (demo.power.charging ? 16 : 0) +
        Math.ceil(
          measureSingleLineCached(
            normalizeDigits(`${demo.power.level}%`),
            "600 11.5px",
          ),
        )
      );
    case "temp":
      return (
        16 +
        Math.ceil(
          measureSingleLineCached(
            normalizeDigits(`${demo.stats.tempC}°`),
            "600 11.5px",
          ),
        )
      );
    case "cpu":
    case "ram":
    case "disk":
      return 58;
    case "wifi":
      return (
        16 +
        Math.ceil(measureSingleLineCached("000%", "600 11.5px"))
      );
    case "net":
      return (
        Math.ceil(
          measureSingleLineCached(
            normalizeDigits(
              `↓${demo.stats.rxMbps.toFixed(1)} ↑${demo.stats.txMbps.toFixed(1)}`,
            ),
            "700 10px",
          ),
        ) + 6
      );
    case "netDown":
    case "netUp":
      return 42;
    case "prayer": {
      const next = getNextPrayerInfo(demo, now);
      return (
        Math.ceil(
          measureSingleLineCached(
            `${next[0]} ${normalizeDigits(fmtTime(next[1], settings.clock24h, DEMO_PRAYER_TIME_ZONE))}`,
            "600 11px",
          ),
        ) + 4
      );
    }
    case "event": {
      const ev = demo.events.find((e) => !e.allDay && e.end > now);
      return ev
        ? Math.min(84, Math.ceil(measureSingleLineCached(ev.title, "600 11px")))
        : 0;
    }
    case "todo": {
      const t = demo.todo.find((x) => !x.done && !x.deletedAt);
      return t
        ? Math.min(120, Math.ceil(measureSingleLineCached(t.text, "600 11px")))
        : 0;
    }
    case "world": {
      const w = getWorldClockDisplay(settings, now);
      if (!w) return 0;
      return (
        Math.min(76, Math.ceil(measureSingleLineCached(w.name, "600 11px"))) +
        4 +
        Math.ceil(measureSingleLineCached(normalizeDigits(w.time), "600 11px"))
      );
    }
  }
}

function renderIdleSlot(
  kind: IdleSlotKind,
  settings: TonznookSettings,
  demo: DemoState,
  now: number,
): ReactNode {
  switch (kind) {
    case "off":
      return null;
    case "time":
      return (
        <span className="text-[11.5px] font-semibold tabular-nums">
          {fmtTime(now, settings.clock24h)}
        </span>
      );
    case "date":
      return (
        <span className="text-[11px] font-semibold text-notch-dim truncate max-w-full">
          {new Date(now).toLocaleDateString([], {
            weekday: "short",
            day: "numeric",
          })}
        </span>
      );
    case "weather": {
      const disp =
        settings.weatherUnit === "fahrenheit"
          ? Math.round((demo.weather.current.temp * 9) / 5 + 32)
          : Math.round(demo.weather.current.temp);
      return (
        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold tabular-nums">
          <WeatherIcon
            code={demo.weather.current.code}
            day={demo.weather.current.day}
            className="size-3.5 text-notch-yellow"
          />
          <span>{disp}°</span>
        </span>
      );
    }
    case "battery":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums">
          {demo.power.charging && (
            <Zap className="size-3 text-notch-green fill-current" />
          )}
          <span>{demo.power.level}%</span>
        </span>
      );
    case "temp":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums">
          <Thermometer className="size-3 text-notch-orange" />
          <span>{demo.stats.tempC}°</span>
        </span>
      );
    case "cpu":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums">
          <span className="text-[9.5px] text-notch-dim">CPU</span>
          <span>{demo.stats.cpu}%</span>
        </span>
      );
    case "ram":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums">
          <span className="text-[9.5px] text-notch-dim">RAM</span>
          <span>{demo.stats.memPct}%</span>
        </span>
      );
    case "disk":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums">
          <span className="text-[9.5px] text-notch-dim">DISK</span>
          <span>{demo.stats.diskPct}%</span>
        </span>
      );
    case "wifi":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums">
          <Wifi className="size-3 text-notch-blue" />
          <span>{demo.stats.wifiQuality}%</span>
        </span>
      );
    case "net":
      return (
        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold tabular-nums">
          <span className="text-notch-green">
            ↓{demo.stats.rxMbps.toFixed(1)}
          </span>
          <span className="text-notch-orange">
            ↑{demo.stats.txMbps.toFixed(1)}
          </span>
        </span>
      );
    case "netDown":
      return (
        <span className="inline-flex items-center gap-0.5 text-[10.5px] font-bold tabular-nums text-notch-green">
          <ArrowDown className="size-2.5" />
          <span>{demo.stats.rxMbps.toFixed(1)}</span>
        </span>
      );
    case "netUp":
      return (
        <span className="inline-flex items-center gap-0.5 text-[10.5px] font-bold tabular-nums text-notch-orange">
          <ArrowUp className="size-2.5" />
          <span>{demo.stats.txMbps.toFixed(1)}</span>
        </span>
      );
    case "prayer": {
      const next = getNextPrayerInfo(demo, now);
      return (
        <span className="inline-flex items-center gap-1 min-w-0 max-w-full text-[11px] font-semibold">
          <span className="truncate">{next[0]}</span>
          <span className="text-notch-dim tabular-nums flex-none">
            {fmtTime(next[1], settings.clock24h, DEMO_PRAYER_TIME_ZONE)}
          </span>
        </span>
      );
    }
    case "event": {
      const ev = demo.events.find((e) => !e.allDay && e.end > now);
      if (!ev) return null;
      return (
        <span className="inline-flex items-center gap-1 min-w-0 max-w-full text-[11px] font-semibold">
          <span className="truncate max-w-[84px]">{ev.title}</span>
        </span>
      );
    }
    case "todo": {
      const t = demo.todo.find((x) => !x.done && !x.deletedAt);
      if (!t) return null;
      return (
        <span className="text-[11px] font-semibold max-w-[120px] truncate">
          {t.text}
        </span>
      );
    }
    case "world": {
      const w = getWorldClockDisplay(settings, now);
      if (!w) return null;
      return (
        <span className="inline-flex items-center gap-1 min-w-0 max-w-full text-[11px] font-semibold tabular-nums">
          <span className="text-notch-dim truncate max-w-[76px]">
            {w.name}
          </span>
          <span className="flex-none">{w.time}</span>
        </span>
      );
    }
  }
}

interface ClosedBarProps {
  settings: TonznookSettings;
  demo: DemoState;
  metrics: ClosedLayoutMetrics;
  claudeRequest?: ClaudeRequestItem | null;
  mode: NotchMode;
  hovering: boolean;
  tucked: boolean;
  resting: boolean;
  accentHex: string;
  now: number;
  peekUntil: number;
  onUntuck: () => void;
  onOpenNotifs: () => void;
  onFaceBurst: (id: string, hand: SVGRectElement) => void;
}

function TeleprompterFloatingStrip({
  tp,
  resting,
}: {
  tp: DemoState["teleprompter"];
  resting: boolean;
}) {
  const script = tp.scripts.find((s) => s.id === tp.activeId) ?? tp.scripts[0];
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [countdown, setCountdown] = useState(() =>
    tp.countdownSec > 0 ? tp.countdownSec : 0,
  );
  const [progress, setProgress] = useState(0);
  const [activeLine, setActiveLine] = useState(0);

  useEffect(() => {
    if (countdown <= 0) return;
    const id = window.setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [countdown]);

  useEffect(() => {
    if (countdown > 0 || !tp.stripPlaying || resting) return;
    let raf = 0;
    let last = performance.now();
    const pxPerSec = Math.max(12, tp.speedWpm * 0.35);

    const step = (nowTs: number) => {
      const dt = Math.min(0.1, (nowTs - last) / 1000);
      last = nowTs;
      const el = scrollRef.current;
      if (el) {
        const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
        el.scrollTop = Math.min(maxScroll, el.scrollTop + pxPerSec * dt);
        setProgress(el.scrollTop / maxScroll);
        const lineNodes = el.querySelectorAll<HTMLElement>("[data-tele-line]");
        let cur = 0;
        const guideY = el.scrollTop + 28;
        lineNodes.forEach((node, idx) => {
          if (node.offsetTop <= guideY) cur = idx;
        });
        setActiveLine(cur);
        if (el.scrollTop >= maxScroll - 1) {
          demoActions.setTeleStripPlaying(false);
          return;
        }
      }
      raf = window.requestAnimationFrame(step);
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [countdown, resting, tp.speedWpm, tp.stripPlaying]);

  if (!script) return null;
  const lines = script.body.split("\n");

  return (
    <div
      className="tele-strip relative size-full flex flex-col px-3.5 py-2 select-none"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between text-[10.5px] text-notch-dim flex-none pb-1 border-b border-notch-fg/8">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-notch-orange font-bold">▸</span>
          <span className="truncate font-semibold text-notch-text">
            {script.name}
          </span>
        </div>
        <div className="flex items-center gap-1 flex-none">
          <button
            type="button"
            onClick={() =>
              demoActions.updateTeleConfig({
                speedWpm: Math.max(60, tp.speedWpm - 15),
              })
            }
            className="size-5 rounded-full bg-notch-faint hover:bg-notch-fg/15 grid place-items-center cursor-pointer"
            title="Slower"
          >
            <Minus className="size-2.5" />
          </button>
          <span className="tabular-nums text-[10px] font-semibold w-10 text-center">
            {tp.speedWpm}w
          </span>
          <button
            type="button"
            onClick={() =>
              demoActions.updateTeleConfig({
                speedWpm: Math.min(280, tp.speedWpm + 15),
              })
            }
            className="size-5 rounded-full bg-notch-faint hover:bg-notch-fg/15 grid place-items-center cursor-pointer"
            title="Faster"
          >
            <Plus className="size-2.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCountdown(0);
              demoActions.setTeleStripPlaying(!tp.stripPlaying);
            }}
            className="h-5 px-2 rounded-full bg-notch-text text-notch-bg font-semibold inline-flex items-center gap-1 cursor-pointer ml-1"
          >
            {tp.stripPlaying ? (
              <>
                <Pause className="size-2.5" /> Pause
              </>
            ) : (
              <>
                <Play className="size-2.5" /> Play
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              if (scrollRef.current) scrollRef.current.scrollTop = 0;
              setProgress(0);
              setActiveLine(0);
              if (tp.countdownSec > 0) setCountdown(tp.countdownSec);
            }}
            title="Restart"
            className="size-5 rounded-full bg-notch-faint hover:bg-notch-fg/15 grid place-items-center cursor-pointer"
          >
            <RotateCcw className="size-2.5" />
          </button>
          <button
            type="button"
            onClick={() => demoActions.setTeleStripOpen(false)}
            title="Stop teleprompter"
            className="size-5 rounded-full bg-notch-faint hover:text-notch-red grid place-items-center cursor-pointer"
          >
            <X className="size-2.5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0">
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const max = Math.max(1, el.scrollHeight - el.clientHeight);
            setProgress(el.scrollTop / max);
          }}
          className="h-full overflow-y-auto no-scrollbar py-3 px-4 text-center space-y-1.5"
        >
          {lines.map((line, idx) => {
            const isCue = /^\[.*\]$/.test(line.trim());
            const isPast = idx < activeLine;
            const isNow = idx === activeLine;
            return (
              <p
                key={idx}
                data-tele-line={idx}
                className={`bidi-plain font-semibold leading-snug transition-opacity ${
                  isCue
                    ? "text-notch-orange text-[12px]"
                    : isNow
                      ? "text-notch-text"
                      : isPast
                        ? "text-notch-dim opacity-45"
                        : "text-notch-text opacity-80"
                }`}
                style={isCue ? undefined : { fontSize: tp.fontSize }}
              >
                {line || "\u00A0"}
              </p>
            );
          })}
          <div className="h-12" />
        </div>

        {countdown > 0 && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm grid place-items-center rounded-notch-input">
            <span className="text-[38px] font-extrabold text-notch-orange tabular-nums">
              {countdown}
            </span>
          </div>
        )}
      </div>

      <div className="h-[2px] rounded-full bg-notch-fg/10 overflow-hidden flex-none mt-1">
        <div
          className="h-full bg-notch-orange origin-left transition-transform duration-100"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>
    </div>
  );
}

export function ClosedBar({
  settings,
  demo,
  metrics,
  claudeRequest = null,
  mode,
  hovering,
  tucked,
  resting,
  accentHex,
  now,
  peekUntil: _peekUntil,
  onOpenNotifs,
  onFaceBurst,
}: Omit<ClosedBarProps, "onUntuck"> & { onUntuck?: () => void }) {
  const [swipe, setSwipe] = useState<{ id: string; startX: number; dx: number } | null>(null);
  const [away, setAway] = useState<{ id: string; dir: 1 | -1 } | null>(null);
  const [middleFit, setMiddleFit] = useState({ width: Infinity, height: 0, clock: true, left: 0, right: 0 });
  const swipeBlockClickUntil = useRef(0);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const leftSideRef = useRef<HTMLDivElement | null>(null);
  const rightSideRef = useRef<HTMLDivElement | null>(null);
  const clockRef = useRef<HTMLDivElement | null>(null);
  const lastPeekRef = useRef<{
    isTrackPeek: boolean;
    peekTitle: string;
    lyric: string;
    lineKey: string;
    trackId: string;
    pieces?: readonly LyricPiece[];
    lyricFallback: readonly string[];
    viewport: number;
    overflow: number;
    readingSize: number;
    startMs: number;
    nextMs: number;
    durationSec: number;
    posMs: number;
    playing: boolean;
    fxKaraoke: boolean;
    lyricsUnder: boolean;
    fontSize: number;
    fontWeight: number;
    stripH: number;
  } | null>(null);

  useEffect(() => {
    if (!away) return;
    const t = window.setTimeout(() => {
      demoActions.markNotifRead(away.id);
      setAway(null);
    }, 260);
    return () => window.clearTimeout(t);
  }, [away]);

  const { activeActivity, activeLyric, peekVisible, stackedNotifs } = metrics;
  const clockCandidate = metrics.middle === "time";
  const faceCandidate = metrics.middle === "face" || metrics.faceToast !== null;
  const faceVisible = faceCandidate && middleFit.width >= COMPACT_FACE_WIDTH;
  const faceTracking = metrics.faceEnabled && faceVisible && !hovering;
  const faceSuspended = settings.compactMiddle === "face" && !tucked && (mode !== "closed" || hovering);
  const compactHeight = metrics.closedRowHeight + metrics.extraClosedHeight;
  const lastCompactHeight = useRef(compactHeight);
  useLayoutEffect(() => {
    if (mode === "closed") lastCompactHeight.current = compactHeight;
  }, [compactHeight, mode]);
  const faceCompletion = metrics.faceToast !== null && metrics.faceToast.reaction.kind !== "pomodoro";
  const face = useFaceReaction({
    enabled: metrics.faceEnabled,
    tracking: faceTracking,
    suspended: faceSuspended,
    hovering,
    idle: faceTracking && !activeActivity && !peekVisible &&
      stackedNotifs.length === 0 && !claudeRequest,
    toast: metrics.faceToast,
    bannerId: stackedNotifs[0]?.id,
    fxCelebrate: settings.fxCelebrate,
    rowRef,
    compactWidth: Math.max(settings.notchWidth, Math.min(WINDOW_BOUNDS.MAX_NOTCH_W, metrics.closedContentWidth)),
    compactHeight,
    room: middleFit,
    onBurst: onFaceBurst,
  });
  const inlineLyrics = metrics.inlineLyricsActive;

  const { track, controls, dispatch, lyricPositionMs } = usePlayback();
  const posMs = lyricPositionMs + LYRIC_LEAD_MS;
  const lf = getLyricFonts(settings);
  const peekTitleText = `${track.title} — ${track.artist}`;
  const stripH = metrics.stripHeight;

  const currentPeekPayload = {
    isTrackPeek: metrics.trackPeekActive,
    trackId: track.id,
    peekTitle: peekTitleText,
    lyric: activeLyric ?? "♪",
    pieces: metrics.activePieces,
    lyricFallback: metrics.lyricFallback,
    readingSize: lf.sub,
    viewport: metrics.underAvail,
    overflow: Math.max(0, measureLyricWidth(activeLyric ?? "", metrics.activePieces, lf.f1, lf.fs) - metrics.underAvail),
    lineKey: `under:${track.id}:${metrics.activeLyricIndex}`,
    startMs: metrics.activeLyricStartMs,
    nextMs: metrics.activeLyricNextMs,
    durationSec: track.duration,
    posMs,
    playing: demo.media.playing && !resting,
    fxKaraoke: settings.fxKaraoke,
    lyricsUnder: Boolean(activeLyric) && settings.lyricsLayout === "under",
    fontSize: lf.one,
    fontWeight: lf.w1,
    stripH,
  };

  useEffect(() => {
    if (tucked || mode === "open") {
      lastPeekRef.current = null;
    } else if (peekVisible) {
      lastPeekRef.current = currentPeekPayload;
    }
  });

  const showCapsMark =
    settings.capsLockMark &&
    demo.lockKeys.caps &&
    activeActivity?.kind !== "transient";
  const aiTopPct =
    settings.aiUsageMark && activeActivity?.kind !== "transient"
      ? getAiTopSessionPct(demo, now)
      : null;

  const showTeleprompter = demo.teleprompter.stripOpen && mode !== "open";
  const hasAiMark = aiTopPct !== null;

  useLayoutEffect(() => {
    if (tucked || showTeleprompter || (!clockCandidate && !faceCandidate)) return;
    const row = rowRef.current;
    const left = leftSideRef.current;
    const right = rightSideRef.current;
    if (!row || !left || !right) return;
    const marks = Array.from(row.querySelectorAll("[data-middle-mark]"));
    const clockParts = Array.from(clockRef.current?.children ?? []) as HTMLElement[];
    const measure = () => {
      const bounds = row.getBoundingClientRect();
      const scale = row.offsetWidth > 0 ? bounds.width / row.offsetWidth : 1;
      if (scale <= 0) return;
      const center = bounds.left + bounds.width / 2;
      const leftEdge = Math.max(left.getBoundingClientRect().right, ...marks.map((mark) => mark.getBoundingClientRect().right));
      const rightEdge = right.getBoundingClientRect().left;
      const leftRoom = Math.floor((center - leftEdge) / scale - MIDDLE_CLEARANCE);
      const rightRoom = Math.floor((rightEdge - center) / scale - MIDDLE_CLEARANCE);
      const width = 2 * Math.min(leftRoom, rightRoom);
      const height = row.clientHeight;
      const clockWidth = clockParts.reduce((sum, part) => sum + part.offsetWidth, 0) +
        Math.max(0, clockParts.length - 1) * 6;
      const clock = width >= clockWidth;
      setMiddleFit((current) =>
        current.left === leftRoom && current.right === rightRoom &&
        current.height === height && current.clock === clock
          ? current
          : { width, height, clock, left: leftRoom, right: rightRoom },
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    [row, left, right, ...marks, ...clockParts].forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [activeActivity?.kind, clockCandidate, faceCandidate, faceCompletion, hasAiMark, showCapsMark, settings.idleClock, settings.compactClockStyle, showTeleprompter, tucked]);

  if (tucked) {
    return null;
  }

  if (showTeleprompter) {
    return <TeleprompterFloatingStrip tp={demo.teleprompter} resting={resting} />;
  }

  const showHoverMiniControls =
    mode === "peek" &&
    settings.hoverMediaControls &&
    !settings.openOnHover &&
    activeActivity?.kind === "music";

  const clockFs = computeClockFont(settings.notchHeight, settings.clockSize);
  const rowH = metrics.closedRowHeight;

  let leftNode: ReactNode = null;
  let rightNode: ReactNode = null;
  let hudPanelNode: ReactNode = null;

  if (activeActivity?.kind === "transient") {
    const tr = activeActivity.transient;
    if (tr.kind === "hud-volume") {
      const lvl = demo.volume.muted ? 0 : demo.volume.level;
      if (settings.hudStyle === "panel") {
        leftNode = (
          <VolumeIcon
            level={demo.volume.level}
            muted={demo.volume.muted}
            className="size-4"
          />
        );
        hudPanelNode = (
          <div className="h-[34px] px-3.5 flex items-center gap-2.5">
            <span className="text-[11.5px] font-semibold text-notch-dim">
              {demo.volume.muted ? "Muted" : "Volume"}
            </span>
            <div className="flex-1 h-[5px] rounded-full bg-notch-fg/18 overflow-hidden">
              <div
                className="h-full rounded-full bg-notch-text transition-[width] duration-100"
                style={{ width: `${lvl}%` }}
              />
            </div>
            <span className="text-[11.5px] font-semibold tabular-nums w-8 text-right">
              {lvl}%
            </span>
          </div>
        );
      } else {
        leftNode = (
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
            <VolumeIcon
              level={demo.volume.level}
              muted={demo.volume.muted}
              className="size-3.5 anim-hud-wiggle"
            />
            <span className="text-notch-dim">
              {demo.volume.muted ? "Muted" : "Volume"}
            </span>
          </span>
        );
        rightNode = (
          <span className="inline-flex items-center gap-2">
            <span className="w-[74px] h-[5px] rounded-full bg-notch-fg/18 overflow-hidden inline-block">
              <span
                className="block h-full rounded-full bg-notch-text transition-[width] duration-100"
                style={{ width: `${lvl}%` }}
              />
            </span>
            <span className="text-[11.5px] font-semibold tabular-nums w-6 text-right">
              {lvl}
            </span>
          </span>
        );
      }
    } else if (tr.kind === "hud-brightness") {
      const lvl = demo.brightness.level;
      if (settings.hudStyle === "panel") {
        leftNode = <Sun className="size-4" />;
        hudPanelNode = (
          <div className="h-[34px] px-3.5 flex items-center gap-2.5">
            <span className="text-[11.5px] font-semibold text-notch-dim">
              Brightness
            </span>
            <div className="flex-1 h-[5px] rounded-full bg-notch-fg/18 overflow-hidden">
              <div
                className="h-full rounded-full bg-notch-text transition-[width] duration-100"
                style={{ width: `${lvl}%` }}
              />
            </div>
            <span className="text-[11.5px] font-semibold tabular-nums w-8 text-right">
              {lvl}%
            </span>
          </div>
        );
      } else {
        leftNode = (
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
            <Sun className="size-3.5 anim-hud-wiggle" />
            <span className="text-notch-dim">Brightness</span>
          </span>
        );
        rightNode = (
          <span className="inline-flex items-center gap-2">
            <span className="w-[74px] h-[5px] rounded-full bg-notch-fg/18 overflow-hidden inline-block">
              <span
                className="block h-full rounded-full bg-notch-text transition-[width] duration-100"
                style={{ width: `${lvl}%` }}
              />
            </span>
            <span className="text-[11.5px] font-semibold tabular-nums w-6 text-right">
              {lvl}
            </span>
          </span>
        );
      }
    } else if (tr.kind === "hud-lock") {
      const label =
        tr.lockKey === "caps"
          ? "Caps Lock"
          : tr.lockKey === "num"
            ? "Num Lock"
            : "Scroll Lock";
      const glyph = tr.lockKey === "caps" ? "A" : tr.lockKey === "num" ? "1" : "↕";
      leftNode = (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
          <span className="size-[15px] border-notch-active border-current rounded-notch-micro grid place-items-center text-[9px] font-extrabold leading-none">
            {glyph}
          </span>
          <span>{label}</span>
        </span>
      );
      rightNode = (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
          <span
            className={`size-1.5 rounded-full ${
              tr.lockOn
                ? "bg-notch-green shadow-[0_0_6px_rgba(48,209,88,0.75)]"
                : "bg-notch-fg/25"
            }`}
          />
          <span>{tr.lockOn ? "On" : "Off"}</span>
        </span>
      );
    } else if (tr.kind === "hud-lang") {
      leftNode = (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
          <Keyboard className="size-3.5" />
          <span className="truncate max-w-[140px]">{demo.inputLang.name}</span>
        </span>
      );
      rightNode = (
        <span className="h-[16px] px-1 border-notch-active border-current rounded-notch-micro grid place-items-center text-[9px] font-extrabold tracking-wider">
          {demo.inputLang.code}
        </span>
      );
    } else if (tr.kind === "hud-airplane") {
      leftNode = (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
          <Plane className="size-3.5 text-notch-orange" />
          <span>Airplane mode</span>
        </span>
      );
      rightNode = (
        <span className="text-[11.5px] font-semibold">
          {demo.radios.airplane ? "On" : "Off"}
        </span>
      );
    } else if (tr.kind === "hud-switch") {
      leftNode = (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
          {tr.switchWarn ? (
            <MicOff className="size-3.5 text-notch-red" />
          ) : (
            <Mic className="size-3.5 text-notch-green" />
          )}
          <span>{tr.switchLabel}</span>
        </span>
      );
      rightNode = (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
          <span
            className={`size-1.5 rounded-full ${
              tr.switchWarn ? "bg-notch-red" : "bg-notch-green"
            }`}
          />
          {tr.switchOn ? "On" : "Off"}
        </span>
      );
    } else if (tr.kind === "charging" || tr.kind === "unplugged") {
      const plugged = tr.kind === "charging";
      leftNode = (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
          {plugged ? (
            <Zap className="size-3.5 text-notch-green fill-current" />
          ) : (
            <Plug className="size-3.5 text-notch-dim" />
          )}
          <span>{plugged ? "Charging" : "On battery"}</span>
        </span>
      );
      rightNode = (
        <span
          className={`text-[11.5px] font-semibold tabular-nums ${
            plugged ? "text-notch-green" : ""
          }`}
        >
          {demo.power.level}%
        </span>
      );
    } else if (tr.kind === "battery-low") {
      leftNode = (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-notch-red">
          <Plug className="size-3.5" />
          <span>Battery low</span>
        </span>
      );
      rightNode = (
        <span className="text-[11.5px] font-bold tabular-nums text-notch-red">
          {demo.power.level}%
        </span>
      );
    } else if (tr.kind === "todo-alert") {
      const nodes = renderTodoClosedNodes({
        id: tr.todoId ?? "t1",
        text: tr.todoText ?? "Task due",
        due: tr.todoDue ?? now,
        isAlert: true,
        roomy: metrics.roomy,
        now,
        clock24h: settings.clock24h,
      });
      leftNode = nodes.left;
      rightNode = nodes.right;
    } else {
      leftNode = faceCompletion ? null : (
        <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full text-[11.5px] font-semibold">
          {tr.toastIcon === "hourglass-end" && (
            <Hourglass
              className="size-3.5 flex-none"
              style={tr.toastColor ? { color: tr.toastColor } : undefined}
            />
          )}
          {!metrics.faceToast && tr.toastIcon === "pomo" && (
            <Timer
              className="size-3.5 flex-none"
              style={tr.toastColor ? { color: tr.toastColor } : undefined}
            />
          )}
          <span
            className="truncate max-w-full"
            style={tr.toastColor ? { color: tr.toastColor } : undefined}
          >
            {tr.toastTitle}
          </span>
        </span>
      );
      rightNode =
        (!faceCompletion && tr.toastSub) || tr.toastTimer ? (
          <span
            className="mini-ctl inline-flex items-center gap-1.5 min-w-0"
            onClick={(e) => (tr.toastTimer ? e.stopPropagation() : undefined)}
          >
            {!faceCompletion && tr.toastSub && (
              <span className="text-[11px] text-notch-dim truncate max-w-full">
                {tr.toastSub}
              </span>
            )}
            {tr.toastTimer && (
              <>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    demoActions.dismissTimerAlert(true);
                  }}
                  className="h-[20px] px-2 rounded-[6px] bg-notch-orange/16 hover:bg-notch-orange/30 text-notch-orange text-[11px] font-semibold whitespace-nowrap transition-colors"
                >
                  +5 min
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    demoActions.dismissTimerAlert(false);
                  }}
                  className="h-[20px] px-2 rounded-[6px] bg-notch-faint hover:bg-notch-fg/15 text-notch-text text-[11px] font-semibold whitespace-nowrap transition-colors"
                >
                  Done
                </button>
              </>
            )}
          </span>
        ) : null;
    }
  } else if (activeActivity?.kind === "music") {
    leftNode = (
      <img
        src={track.artwork}
        alt={track.title}
        className={`${
          metrics.lyricsTwo ? "size-[28px] rounded-notch-input" : "size-[22px] rounded-notch-control"
        } object-cover flex-none transition-transform duration-300 ${
          demo.media.playing ? "scale-100" : "scale-90 brightness-75 grayscale-[0.3]"
        }`}
        style={{ boxShadow: `0 0 10px ${accentHex}44` }}
      />
    );
    rightNode = showHoverMiniControls ? (
      <div
        className="flex items-center gap-0.5"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          disabled={!controls.previous}
          onClick={() => dispatch({ action: "previous" })}
          title="Previous"
          className="size-[22px] rounded-notch-control grid place-items-center hover:bg-notch-faint"
        >
          <SkipBack className="size-3" />
        </button>
        <button
          type="button"
          disabled={!controls.toggle}
          onClick={() => dispatch({ action: "toggle" })}
          title="Play / Pause"
          className="size-[22px] rounded-notch-control grid place-items-center hover:bg-notch-faint"
        >
          {demo.media.playing ? (
            <Pause className="size-3" />
          ) : (
            <Play className="size-3" />
          )}
        </button>
        <button
          type="button"
          disabled={!controls.next}
          onClick={() => dispatch({ action: "next" })}
          title="Next"
          className="size-[22px] rounded-notch-control grid place-items-center hover:bg-notch-faint"
        >
          <SkipForward className="size-3" />
        </button>
      </div>
    ) : settings.visualizer ? (
      <div
        className={`music-viz flex items-center justify-center gap-[1.75px] h-[18px] ${
          settings.visualizerStyle === "spectrum" ? "w-[30px]" : "w-[22px]"
        } ${!demo.media.playing || resting ? "viz-paused" : ""}`}
      >
        {(settings.visualizerStyle === "spectrum"
          ? [0.71, 0.53, 0.87, 0.62, 0.77, 0.58, 0.81, 0.66]
          : [0.71, 0.53, 0.87, 0.62, 0.77]
        ).map((dur, idx) => (
          <i
            key={idx}
            className="block w-[2.5px] rounded-full anim-viz-bar"
            style={{
              backgroundColor: track.accent || accentHex,
              animationDuration: `${dur}s`,
              animationDelay: `${-idx * 0.14}s`,
            }}
          />
        ))}
      </div>
    ) : (
      <Music className="size-3.5 text-notch-dim" />
    );
  } else if (activeActivity?.kind === "pomodoro") {
    const isWork = demo.pomo.phase === "work";
    const rem = getPomoRemaining(demo.pomo, now);
    const frac = demo.pomo.total > 0 ? 1 - rem / demo.pomo.total : 0;
    const r = 7;
    const c = 2 * Math.PI * r;
    const col = isWork ? "#ff6b4a" : "#30d158";
    leftNode = (
      <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full text-[11.5px] font-semibold">
        <svg viewBox="0 0 18 18" className="size-[15px] flex-none">
          <circle
            cx="9"
            cy="9"
            r={r}
            fill="none"
            stroke="rgba(var(--notch-fg), 0.18)"
            strokeWidth="2.4"
          />
          <circle
            cx="9"
            cy="9"
            r={r}
            fill="none"
            stroke={col}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - Math.max(0, Math.min(1, frac)))}
            transform="rotate(-90 9 9)"
          />
        </svg>
        <span className={`truncate ${isWork ? "" : "text-notch-green"}`}>
          {isWork ? "Focus" : "Break"}
        </span>
      </span>
    );
    rightNode = (
      <span className="text-[12px] font-bold tabular-nums whitespace-nowrap">
        {fmtMmSs(rem)}
      </span>
    );
  } else if (activeActivity?.kind === "timer") {
    const leftMs = getTimerLeft(demo.timer, now);
    leftNode = (
      <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full text-[11.5px] font-semibold">
        <Hourglass className="size-3.5 flex-none text-notch-orange" />
        <span className="text-notch-dim truncate">Timer</span>
      </span>
    );
    rightNode = (
      <span className="text-[12px] font-bold tabular-nums whitespace-nowrap">
        {fmtMmSs(leftMs)}
      </span>
    );
  } else if (activeActivity?.kind === "stopwatch") {
    const elapsedMs = getStopwatchElapsed(demo.stopwatch, now);
    leftNode = (
      <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full text-[11.5px] font-semibold">
        <Timer className="size-3.5 flex-none text-notch-yellow" />
        <span className="text-notch-dim truncate">Stopwatch</span>
      </span>
    );
    rightNode = (
      <span className="text-[12px] font-bold tabular-nums whitespace-nowrap">
        {fmtMmSs(elapsedMs)}
      </span>
    );
  } else if (activeActivity?.kind === "prayer-soon") {
    leftNode = (
      <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full text-[11.5px] font-semibold">
        <Landmark className="size-3.5 flex-none text-notch-green" />
        <span className="truncate">{activeActivity.name}</span>
      </span>
    );
    rightNode = (
      <span className="text-[12px] font-bold tabular-nums whitespace-nowrap">
        {fmtMmSs(activeActivity.at - now)}
      </span>
    );
  } else if (activeActivity?.kind === "todo-due") {
    const nodes = renderTodoClosedNodes({
      id: activeActivity.id,
      text: activeActivity.text,
      due: activeActivity.due,
      isAlert: false,
      roomy: metrics.roomy,
      now,
      clock24h: settings.clock24h,
    });
    leftNode = nodes.left;
    rightNode = nodes.right;
  } else if (activeActivity?.kind === "event-soon") {
    const mins = Math.max(0, Math.ceil((activeActivity.start - now) / 60_000));
    leftNode = (
      <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full text-[11.5px] font-semibold">
        <Calendar className="size-3.5 flex-none" style={{ color: activeActivity.color }} />
        <span className={`truncate ${metrics.roomy ? "" : "max-w-[96px]"}`}>
          {activeActivity.title}
        </span>
      </span>
    );
    rightNode = (
      <span className="text-[11px] font-semibold text-notch-dim whitespace-nowrap">
        in {mins}m
      </span>
    );
  } else if (activeActivity?.kind === "fps") {
    const col =
      activeActivity.fps >= 55
        ? "var(--notch-green)"
        : activeActivity.fps >= 30
          ? "var(--notch-orange)"
          : "var(--notch-red)";
    leftNode = (
      <span className="inline-flex items-baseline gap-1 text-[11px] font-bold tabular-nums">
        <span className="text-[9.5px] text-notch-dim">FPS</span>
        <span style={{ color: col }}>{activeActivity.fps}</span>
      </span>
    );
    rightNode = (
      <span className="inline-flex items-center gap-2 text-[10.5px] font-bold tabular-nums">
        <span>
          <em className="not-italic text-[9.5px] text-notch-dim mr-0.5">
            CPU
          </em>
          {demo.stats.cpu}%
        </span>
        <span>{demo.stats.tempC}°</span>
      </span>
    );
  } else if (activeActivity?.kind === "sys") {
    leftNode = (
      <span className="inline-flex items-center gap-2 text-[10.5px] font-bold tabular-nums">
        <span>
          <em className="not-italic text-[9.5px] text-notch-dim mr-0.5">
            CPU
          </em>
          {demo.stats.cpu}%
        </span>
        <span>
          <em className="not-italic text-[9.5px] text-notch-dim mr-0.5">
            RAM
          </em>
          {demo.stats.memPct}%
        </span>
      </span>
    );
    rightNode = (
      <span className="inline-flex items-center gap-2 text-[10.5px] font-bold tabular-nums">
        <span className="inline-flex items-center text-notch-green">
          <ArrowDown className="size-2.5" />
          {demo.stats.rxMbps.toFixed(1)}
        </span>
        <span className="inline-flex items-center text-notch-orange">
          <ArrowUp className="size-2.5" />
          {demo.stats.txMbps.toFixed(1)}
        </span>
      </span>
    );
  } else {
    leftNode = renderIdleSlot(settings.idleLeft, settings, demo, now);
    rightNode = renderIdleSlot(settings.idleRight, settings, demo, now);
  }

  const timeFormatted = fmtTime(now, settings.clock24h);
  const shortDate = new Date(now).toLocaleDateString([], {
    weekday: "short",
    day: "numeric",
  });

  const progressRatio =
    track.duration > 0 ? Math.min(1, demo.media.position / track.duration) : 0;

  const inlineMainFont = metrics.lyricsTwo ? lf.f2 : lf.f1;
  const inlineScrollOver =
    inlineLyrics && activeLyric && metrics.inlineAvail > 0
      ? Math.max(
          0,
          measureLyricWidth(activeLyric, metrics.activePieces, inlineMainFont, lf.fs) - metrics.inlineAvail,
        )
      : 0;
  const artBgOpacity =
    inlineLyrics && settings.lyricsArtBg > 0
      ? Math.max(0, Math.min(1, settings.lyricsArtBg / 100))
      : 0;

  const padX = (activeActivity?.kind === "music" ? 13 : 10) + metrics.markPad;
  const clockFit = metrics.styledClock
    ? fitCompactClock(
        settings.compactClockStyle,
        settings.clock24h,
        clockFs,
        middleFit.width,
        Math.max(0, Math.min(middleFit.height || rowH, rowH) - 8),
        metrics.clockDateTextWidth,
      )
    : null;
  const clockVisible = clockCandidate && (clockFit?.fits ?? middleFit.clock);
  const activePeek = peekVisible ? currentPeekPayload :
    lastPeekRef.current?.trackId === track.id ? lastPeekRef.current : null;
  const rightKeepFixed =
    Boolean(activeActivity) &&
    (faceCompletion || activeActivity?.kind !== "transient" ||
      activeActivity.transient.kind === "todo-alert");
  return (
    <div className="relative size-full flex flex-col">
      {settings.compactMiddle === "face" && settings.fxGlow && (
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-[max(0px,calc(100%-var(--face-glow-edge)))] h-[min(100%,44px,var(--face-glow-edge))] bg-[linear-gradient(90deg,#12d6fd,#168dfb_30%,#325cf7_57%,#9545ff)] mask-[linear-gradient(to_top,black,rgb(0_0_0/70%)_9%,rgb(0_0_0/39%)_23%,rgb(0_0_0/17%)_43%,rgb(0_0_0/6%)_63%,rgb(0_0_0/1%)_84%,transparent)] transition-opacity motion-reduce:transition-none! ${
            face.glowNear ? "opacity-94 duration-300" : "opacity-0 duration-480"
          }`}
          aria-hidden="true"
          style={{ "--face-glow-edge": `${mode === "closed" ? compactHeight : lastCompactHeight.current}px` } as CSSProperties}
        />
      )}
      <span className="sr-only" role="status">
        {faceCompletion && (
          <span key={metrics.faceToast?.reaction.id}>{metrics.faceToast?.title}</span>
        )}
      </span>
      {/* Blurred Album Art background behind inline lyrics (`#lyrArt`) */}
      {artBgOpacity > 0 && (
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-400"
          style={{ height: rowH, opacity: artBgOpacity }}
          aria-hidden="true"
        >
          <img
            src={track.artwork}
            alt=""
            className="absolute -inset-4 size-[calc(100%+32px)] object-cover blur-md brightness-55 saturate-120"
          />
        </div>
      )}

      {/* Main collapsed top strip (poni-frontend `#closed` flex + `.gap` + absolute `#idleClock` / `#lyrInline`) */}
      <div
        ref={rowRef}
        dir="ltr"
        className="relative flex items-center gap-[6px] flex-none"
        style={{ height: rowH, padding: `0 ${padX}px` }}
      >
        {/* Corner marks at left edge (`#capsMark` & `#aiMark`, poni-frontend) */}
        {showCapsMark && (
          <span
            title="Caps Lock is on"
            data-middle-mark
            className="absolute left-[9px] top-1/2 -translate-y-1/2 pointer-events-none text-notch-text opacity-80"
          >
            <span className="size-4 border-[1.3px] border-current rounded-[3.5px] grid place-items-center text-[8px] font-extrabold leading-none">
              A
            </span>
            <span className="absolute top-[-1.5px] right-[-1.5px] size-1 rounded-full bg-notch-green shadow-[0_0_4px_rgba(48,209,88,0.8)]" />
          </span>
        )}
        {aiTopPct !== null && (
          <span
            title={`AI session usage ${Math.round(aiTopPct)}%`}
            data-middle-mark
            className="absolute top-1/2 -translate-y-1/2 grid pointer-events-none"
            style={{ left: 9 + (showCapsMark ? CAPS_ROOM : 0) }}
          >
            <svg viewBox="0 0 18 18" className="size-[14px]">
              <circle
                cx="9"
                cy="9"
                r="7"
                fill="none"
                stroke="rgba(var(--notch-fg),0.18)"
                strokeWidth="2.4"
              />
              <circle
                cx="9"
                cy="9"
                r="7"
                fill="none"
                stroke={
                  aiTopPct >= 90
                    ? "var(--notch-red)"
                    : aiTopPct >= 70
                      ? "var(--notch-orange)"
                      : "var(--notch-green)"
                }
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 7}`}
                strokeDashoffset={`${2 * Math.PI * 7 * (1 - Math.max(0, Math.min(1, aiTopPct / 100)))}`}
                transform="rotate(-90 9 9)"
              />
            </svg>
          </span>
        )}

        {/* Left side (`#closedLeft`) */}
        <div
          ref={leftSideRef}
          className="flex items-center gap-[7px] min-w-0 h-full anim-swap-in"
        >
          {leftNode}
        </div>

        {/* Spacer (`.gap`) */}
        <div className="flex-1" />

        {/* Right side (`#closedRight`) */}
        <div
          ref={rightSideRef}
          className={`flex items-center gap-[7px] h-full justify-end anim-swap-in ${
            rightKeepFixed ? "flex-none" : "min-w-0"
          }`}
        >
          {rightNode}
        </div>

        {faceVisible && (
          <Face key={metrics.faceToast?.reaction.id ?? "middle"} artRef={face.artRef} handRef={face.handRef}
            pose={faceTracking ? face.pose : "idle"} toast={metrics.faceToast}
            glow={settings.fxGlow} compact={middleFit.width < FACE_WIDTH} />
        )}

        {/* Centered Idle / Beside-Activity Clock (`#idleClock`, poni-frontend) */}
        {clockCandidate && (
          <div
            ref={clockRef}
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
            aria-hidden={!clockVisible}
            style={{
              opacity: clockVisible ? 0.92 : 0,
              transform: clockVisible ? "none" : "scale(0.85)",
              transition:
                "opacity 0.25s ease 0.08s, transform 0.4s var(--spring) 0.05s",
            }}
          >
            <CompactClock
              style={settings.compactClockStyle}
              color={settings.compactClockColor}
              now={now}
              h24={settings.clock24h}
              time={timeFormatted}
              date={settings.idleClock === "date" ? shortDate : undefined}
              fontSize={clockFit?.fontSize ?? clockFs}
              bold={settings.clockBold}
              compact={clockFit?.compact}
            />
          </div>
        )}

        {/* Inline Lyrics (`#lyrInline`, poni-frontend) */}
        {inlineLyrics && activeLyric && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-px pointer-events-none"
            style={{ padding: `0 ${metrics.lyrSide}px` }}
          >
            <KaraokeLine
              text={activeLyric}
              lineKey={`${track.id}:${metrics.activeLyricIndex}`}
              startMs={metrics.activeLyricStartMs}
              nextMs={metrics.activeLyricNextMs}
              durationSec={track.duration}
              posMs={posMs}
              playing={demo.media.playing && !resting}
              enabled={settings.fxKaraoke}
              live={inlineLyrics}
              scrollOverPx={inlineScrollOver}
              pieces={metrics.activePieces}
              readingSize={lf.sub}
              style={{
                maxWidth: "min(100%, " + metrics.inlineAvail + "px)",
                fontSize: metrics.lyricsTwo ? lf.two : lf.one,
                fontWeight: metrics.lyricsTwo ? lf.w2 : lf.w1,
              }}
              className="text-notch-text"
            />
            {metrics.lyricFallback.length > 0 && (
              <LyricFallback
                key={track.id}
                lines={metrics.lyricFallback}
                fontSize={lf.sub}
                maxWidth={metrics.inlineAvail}
                visible={mode !== "open"}
              />
            )}
          </div>
        )}
      </div>

      {/* Optional HUD panel row */}
      {hudPanelNode}

      {/* Track sneak peek or lyrics under-strip (`#peek`, poni-frontend) */}
      {peekVisible && <div className="flex-none" style={{ height: stripH }} />}
      <div
        className={`closed-peek-strip pointer-events-none absolute inset-x-0 flex items-center justify-center gap-2 overflow-hidden px-4 text-notch-base font-semibold whitespace-nowrap text-notch-text transition-opacity duration-250 ${
          peekVisible ? "opacity-100 delay-120" : "opacity-0"
        }`}
        style={{
          top: hudPanelNode ? rowH + 34 : rowH,
          height: activePeek?.stripH ?? stripH,
        }}
      >
        {activePeek &&
          (activePeek.isTrackPeek ? (
            <span
              dir="auto"
              className="bidi-plain max-w-full whitespace-nowrap overflow-hidden text-ellipsis"
            >
              {activePeek.peekTitle}
            </span>
          ) : (
            <>
              <Music className="size-3 flex-none text-notch-accent" />
              <div className="min-w-0 flex flex-col items-center" style={{ maxWidth: activePeek.viewport }}>
                <KaraokeLine
                  text={activePeek.lyric}
                  pieces={activePeek.pieces}
                  readingSize={activePeek.readingSize}
                  scrollOverPx={activePeek.overflow}
                  lineKey={activePeek.lineKey}
                  startMs={activePeek.startMs}
                  nextMs={activePeek.nextMs}
                  durationSec={activePeek.durationSec}
                  posMs={activePeek.posMs}
                  playing={activePeek.playing}
                  enabled={activePeek.fxKaraoke}
                  live={activePeek.lyricsUnder && peekVisible}
                  style={{
                    maxWidth: "min(100%, " + activePeek.viewport + "px)",
                    fontSize: activePeek.fontSize,
                    fontWeight: activePeek.fontWeight,
                  }}
                />
                {activePeek.lyricFallback.length > 0 && (
                  <LyricFallback
                    key={activePeek.trackId}
                    lines={activePeek.lyricFallback}
                    fontSize={activePeek.readingSize}
                    maxWidth={activePeek.viewport}
                    visible={peekVisible}
                  />
                )}
              </div>
            </>
          ))}
      </div>

      {/* Claude Code Request Card under closed bar */}
      {claudeRequest && mode !== "open" && (
        <div
          className="claude-stack px-2.5 pt-1 flex flex-col gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="rounded-notch-card bg-notch-faint px-2.5 py-2 flex flex-col gap-1.5 anim-nf-drop">
            <div className="flex items-center gap-2 min-w-0 text-[12px]">
              <span className="size-5 rounded-notch-control bg-claude-terracotta/20 text-claude-ink grid place-items-center text-[10px] font-bold flex-none">
                C
              </span>
              <span className="font-bold truncate">Claude Code</span>
              <span className="ml-auto px-2 py-0.5 rounded-full bg-notch-fg/10 text-notch-dim text-[10px] truncate max-w-[120px]">
                {claudeRequest.project}
              </span>
            </div>
            <div className="flex items-baseline gap-2 min-w-0 px-2 py-1 rounded-notch-input bg-black/35 font-mono text-[11px]">
              <span className="text-claude-ink font-semibold flex-none">
                {claudeRequest.tool}
              </span>
              <span className="bidi-plain truncate text-notch-text">
                {claudeRequest.detail}
              </span>
            </div>
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => demoActions.resolveClaudeRequest(false)}
                className="h-[22px] px-2.5 rounded-notch-control bg-notch-fg/10 hover:bg-notch-fg/18 text-notch-red text-[11px] font-semibold transition-colors"
              >
                Deny
              </button>
              <button
                type="button"
                onClick={() => demoActions.resolveClaudeRequest(true)}
                className="h-[22px] px-2.5 rounded-notch-control bg-notch-blue hover:brightness-110 text-white text-[11px] font-semibold transition"
              >
                Allow
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stacked live notification cards (or quiet icon+count pill) */}
      {stackedNotifs.length > 0 && demo.quietPopups ? (
        <div
          className="px-2.5 pt-1 flex justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onOpenNotifs()}
            className="h-7 px-3 rounded-full bg-notch-fg/10 hover:bg-notch-fg/15 inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer"
          >
            <Bell className="size-3 text-notch-orange" />
            <span>
              {stackedNotifs.length}{" "}
              {stackedNotifs.length === 1 ? "notification" : "notifications"}
            </span>
          </button>
        </div>
      ) : stackedNotifs.length > 0 && settings.fxNotifStack ? (
        <div
          className={`notif-stack pile relative mx-2.5 mt-1 ${swipe ? "swiping" : ""}`}
          style={{
            height:
              62 +
              (Math.min(stackedNotifs.length, 3) - 1) * 12 +
              (stackedNotifs.length > 3 ? 20 : 0),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {stackedNotifs.slice(0, 4).map((n, idx) => {
            const isFront = idx === 0;
            const isAwayCard = away?.id === n.id;
            const swipeProgress =
              swipe && swipe.id === stackedNotifs[0]?.id
                ? Math.min(1, Math.abs(swipe.dx) / 90)
                : away
                  ? 1
                  : 0;
            const q = isFront ? 0 : Math.max(0, idx - swipeProgress);
            const scale = 1 - 0.06 * q;
            const clampedQ = Math.min(1, Math.max(0, q));
            const cut = clampedQ * (62 - 12 / scale) - (1 - clampedQ) * 12;
            const opacity =
              q <= 2 ? 1 - 0.18 * q : Math.max(0, (3 - q) * 0.64);
            const cardTransform = isAwayCard
              ? `translateX(${(away?.dir ?? 1) * 240}px) rotate(${(away?.dir ?? 1) * 8}deg)`
              : isFront && swipe?.id === n.id
                ? `translateX(${swipe.dx}px) rotate(${(swipe.dx * 0.03).toFixed(2)}deg)`
                : `translateY(${(12 * q).toFixed(1)}px) scale(${scale.toFixed(4)})`;

            return (
              <div
                key={n.id}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isFront || performance.now() < swipeBlockClickUntil.current) return;
                  demoActions.markNotifRead(n.id);
                  onOpenNotifs();
                }}
                onPointerDown={(e) => {
                  if (!isFront || e.button !== 0) return;
                  if ((e.target as HTMLElement).closest("button")) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setSwipe({ id: n.id, startX: e.clientX, dx: 0 });
                }}
                onPointerMove={(e) => {
                  if (!swipe || swipe.id !== n.id) return;
                  const dx = e.clientX - swipe.startX;
                  setSwipe({ ...swipe, dx });
                }}
                onPointerUp={() => {
                  if (!swipe || swipe.id !== n.id) return;
                  const dx = swipe.dx;
                  if (Math.abs(dx) > 6) {
                    swipeBlockClickUntil.current = performance.now() + 180;
                  }
                  setSwipe(null);
                  if (Math.abs(dx) >= 90) {
                    setAway({ id: n.id, dir: dx >= 0 ? 1 : -1 });
                  }
                }}
                onPointerCancel={() => {
                  if (swipe?.id === n.id) setSwipe(null);
                }}
                style={{
                  transform: cardTransform,
                  clipPath: isFront ? undefined : `inset(${cut.toFixed(1)}px -12px -12px -12px)`,
                  opacity: isAwayCard
                    ? 0
                    : isFront && swipe?.id === n.id
                      ? Math.max(0.25, 1 - Math.abs(swipe.dx) / 180)
                      : opacity,
                  zIndex: 4 - idx,
                  ["--nf-in" as string]: (1 - clampedQ).toFixed(2),
                }}
                className={`nf-card absolute inset-x-0 top-0 h-[62px] rounded-notch-card px-2.5 pr-7 flex items-center gap-2.5 cursor-pointer select-none ${
                  isFront ? "front" : ""
                } ${isAwayCard ? "nf-away" : ""} ${idx === 0 && !swipe && !away ? "anim-nf-drop" : ""}`}
              >
                <div className="size-9 rounded-notch-input bg-notch-fg/10 grid place-items-center flex-none text-notch-dim">
                  <Bell className="size-4" />
                </div>
                <div className="min-w-0 flex-1 flex flex-col">
                  <div className="flex items-center justify-between text-[10px] text-notch-dim">
                    <span className="truncate">{n.app}</span>
                    <span className="tabular-nums">now</span>
                  </div>
                  <div className="bidi-plain text-[12px] font-bold truncate">
                    {n.title}
                  </div>
                  <div className="bidi-plain text-[11px] text-notch-dim truncate">
                    {n.body}
                  </div>
                </div>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    demoActions.markNotifRead(n.id);
                  }}
                  title="Dismiss"
                  className="absolute top-1.5 right-1.5 size-5 rounded-full bg-notch-fg/10 hover:bg-notch-fg/25 grid place-items-center text-notch-dim hover:text-notch-text"
                >
                  <X className="size-2.5" />
                </button>
              </div>
            );
          })}
          {stackedNotifs.length > 3 && (
            <div
              className="absolute inset-x-0 text-center text-[10px] font-semibold text-notch-dim pointer-events-none"
              style={{ top: 62 + 2 * 12 + 4 }}
            >
              +{stackedNotifs.length - 3} more
            </div>
          )}
        </div>
      ) : stackedNotifs.length > 0 ? (
        <div
          className="px-2.5 pt-1 flex flex-col gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {stackedNotifs.map((n, idx) => (
            <div
              key={n.id}
              onClick={(e) => {
                e.stopPropagation();
                demoActions.markNotifRead(n.id);
                onOpenNotifs();
              }}
              className={`nf-card relative h-[62px] rounded-notch-card bg-notch-faint hover:bg-notch-fg/10 px-2.5 pr-7 flex items-center gap-2.5 cursor-pointer transition-colors ${
                idx === 0 ? "anim-nf-drop" : ""
              }`}
            >
              <div className="size-9 rounded-[10px] bg-notch-fg/10 grid place-items-center flex-none text-notch-dim">
                <Bell className="size-4" />
              </div>
              <div className="min-w-0 flex-1 flex flex-col">
                <div className="flex items-center justify-between text-[10px] text-notch-dim">
                  <span className="truncate">{n.app}</span>
                  <span className="tabular-nums">now</span>
                </div>
                <div className="bidi-plain text-[12px] font-bold truncate">
                  {n.title}
                </div>
                <div className="bidi-plain text-[11px] text-notch-dim truncate">
                  {n.body}
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  demoActions.markNotifRead(n.id);
                }}
                title="Dismiss"
                className="absolute top-1.5 right-1.5 size-5 rounded-full bg-notch-fg/10 hover:bg-notch-fg/25 grid place-items-center text-notch-dim hover:text-notch-text"
              >
                <X className="size-2.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Bottom thin music progress line (#mProg) */}
      {settings.musicProgress &&
        demo.media.active &&
        settings.mediaEnabled &&
        track.duration > 0 &&
        mode !== "open" &&
        !tucked &&
        (activeActivity?.kind === "music" || peekVisible) && (
          <div
            className="absolute left-3 right-3 h-[2px] rounded-full bg-notch-fg/10 overflow-hidden pointer-events-none"
            style={{
              top: peekVisible ? rowH + stripH - 2 : rowH - 2,
            }}
          >
            <div
              className="h-full origin-left transition-transform duration-300"
              style={{
                transform: `scaleX(${progressRatio})`,
                backgroundColor: settings.colorGlow ? accentHex : "#ffffff",
              }}
            />
          </div>
        )}
    </div>
  );
}
