import { LYRIC_SOURCES, type LyricSource } from "../features/music/lyrics";
import { useSyncExternalStore } from "react";
import type { ClockSize, DockStyleKind, LookKind } from "../design/looks";
import {
  normalizeCompactClockColor,
  normalizeCompactClockStyle,
  type CompactClockColor,
  type CompactClockStyle,
} from "../design/compactClock";
import type { NotchLayoutStyle, PositionMode } from "../shell/geometry";

export const ALL_MODULE_IDS = [
  "home",
  "dashboard",
  "control",
  "calendar",
  "prayer",
  "shelf",
  "todo",
  "notes",
  "pomodoro",
  "weather",
  "health",
  "screentime",
  "dayprogress",
  "bluetooth",
  "stats",
  "translate",
  "chat",
  "github",
  "radio",
  "bookmarks",
  "aiusage",
  "worldclock",
  "teleprompter",
] as const;

export type ModuleId = (typeof ALL_MODULE_IDS)[number];

export const NEW_MODULES: readonly ModuleId[] = ["worldclock", "teleprompter"];

export type NotchShadowMode = "always" | "opening" | "off";
export type PrayerBackground = "animated" | "static" | "off";

export type IdleSlotKind =
  | "off"
  | "weather"
  | "battery"
  | "date"
  | "prayer"
  | "event"
  | "todo"
  | "time"
  | "temp"
  | "cpu"
  | "ram"
  | "disk"
  | "wifi"
  | "net"
  | "netDown"
  | "netUp"
  | "world";

export type BuddyLook = "cat" | "dog" | "owl" | "image";
export type BuddySide = "left" | "center" | "right" | "free";
export interface BuddySkinMeta {
  idle: string | null;
  sleep: string | null;
  talk: string | null;
  at: number;
}
export interface BuddyFreePos {
  x: number;
  y: number;
}
export type DashboardWidgetId =
  | "weather"
  | "toggles"
  | "launcher"
  | "nextevent"
  | "clock"
  | "media"
  | "todo"
  | "pomodoro"
  | "health"
  | "screentime"
  | "stats"
  | "prayer"
  | "world"
  | "dayprogress"
  | "quote";

export interface ModuleConfig {
  id: ModuleId;
  on: boolean;
}

export interface WorldClockPlace {
  name: string;
  tz: string;
}

export interface TonznookSettings {
  // Position & Motion
  positionMode: PositionMode;
  notchWidth: number;
  notchHeight: number;
  expandedWidth: number;
  expandedHeight: number;
  expandedHeightTall: number;
  notchTopGap: number;
  notchCurve: number;
  notchShadow: NotchShadowMode;
  fxTabSlide: boolean;
  fxNotifStack: boolean;
  fxGlow: boolean;
  fxTimerLine: boolean;
  fxCelebrate: boolean;
  haptics: boolean;
  openOnHover: boolean;
  hoverDelay: number;
  closeDelay: number;
  autoHide: boolean;
  supportButton: boolean;
  hideButton: boolean;

  // Look & Clock
  notchLayout: NotchLayoutStyle;
  notchLook: LookKind;
  dockStyle: DockStyleKind;
  notchColor: string;
  wallpaperColor: string;
  notchOpacity: number;
  warmNight: boolean;
  warmNightStrength: number;
  headerClock: boolean;
  clock24h: boolean;
  clockSize: ClockSize;
  clockBold: boolean;
  clockWithActivities: boolean;
  capsLockMark: boolean;
  aiUsageMark: boolean;
  idleClock: "time" | "date" | "off";
  compactMiddle: "face" | "time";
  compactClockStyle: CompactClockStyle;
  compactClockColor: CompactClockColor;
  idleLeft: IdleSlotKind;
  idleRight: IdleSlotKind;

  // Live Activities & Media
  liveActivity: boolean;
  liveRotate: boolean;
  liveSources: {
    media: boolean;
    pomodoro: boolean;
    timer: boolean;
    todo: boolean;
    calendar: boolean;
    prayer: boolean;
    system: boolean;
  };
  mediaEnabled: boolean;
  lyricsEnabled: boolean;
  lyricsPronunciation: boolean;
  lyricSources: readonly LyricSource[];
  lyricsLayout: "inline" | "under";
  lyricsOffsetMs: number;
  lyricsDictionaryChoice: "unset" | "attempted" | "enabled" | "disabled";
  lyricsLongLines: "widen" | "scroll";
  lyricsTextSize: "small" | "normal" | "large";
  lyricsBold: boolean;
  lyricsArtBg: number;
  fxKaraoke: boolean;
  colorGlow: boolean;
  visualizer: boolean;
  visualizerStyle: "bars" | "spectrum";
  hoverMediaControls: boolean;
  sneakPeek: boolean;
  musicProgress: boolean;
  hudStyle: "inline" | "panel";

  // Modules & Features
  modules: ModuleConfig[];
  defaultTab: ModuleId;
  seenModules: ModuleId[];
  shelfEnabled: boolean;
  clipboardHistory: boolean;
  statsEnabled: boolean;
  tempEnabled: boolean;
  fpsCounter: boolean;
  healthEyeBreaks: boolean;
  bluetoothEnabled: boolean;
  batteryEnabled: boolean;
  showBatteryPercent: boolean;
  batteryStyle: "bar" | "ring";
  notifEnabled: boolean;
  notifFollowDnd: boolean;
  notifSeconds: number;
  mirrorEnabled: boolean;
  mirrorShape: "rounded" | "circle";
  dashboardWidgets: DashboardWidgetId[];

  // 3D Buddy
  catEnabled: boolean;
  catLook: BuddyLook;
  catColor: string;
  catSide: BuddySide;
  catSize: number;
  catOpacity: number;
  catSleep: boolean;
  catHideWhenOpen: boolean;
  catAutoHide: boolean;
  catChat: boolean;
  catSkin: BuddySkinMeta;
  catFreePos: BuddyFreePos | null;

  // Domain Settings
  prayerEnabled: boolean;
  prayerBefore: number;
  prayerBackground: PrayerBackground;
  prayerLocation: { name: string; lat: number; lon: number; tz: string };
  weatherUnit: "celsius" | "fahrenheit";
  pomoWork: number;
  pomoShort: number;
  pomoLong: number;
  pomoCycles: number;
  pomoAutoBreak: boolean;
  pomoAutoWork: boolean;
  pomoSound: boolean;
  focusSound: string;
  focusSoundVolume: number;
  focusSoundBreaks: boolean;
  timerPresets: number[];
  timerRemember: boolean;
  timerThenBreak: boolean;
  todoLateMinutes: number;
  todoTrashDays: number;
  wakeTime: string;
  bedTime: string;
  aiUsageClaude: boolean;
  aiUsageCodex: boolean;
  worldClocks: WorldClockPlace[];
  userName: string;

  // Stage 1 Native Display Controls
  displayMonitor: string | null;
  displayOffset: number;
  hideFullscreen: boolean;
  hideMaximized: boolean;
}

const STORAGE_KEY = "tonznook.settings.v1";

export const DEFAULT_SETTINGS: TonznookSettings = {
  positionMode: "anchored",
  notchWidth: 200,
  notchHeight: 32,
  expandedWidth: 680,
  expandedHeight: 196,
  expandedHeightTall: 268,
  notchTopGap: 10,
  notchCurve: 0,
  notchShadow: "always",
  fxTabSlide: true,
  fxNotifStack: true,
  fxGlow: true,
  fxTimerLine: true,
  fxCelebrate: true,
  haptics: true,
  openOnHover: true,
  hoverDelay: 120,
  closeDelay: 380,
  autoHide: false,
  supportButton: true,
  hideButton: true,

  notchLayout: "classic",
  notchLook: "black",
  dockStyle: "black",
  notchColor: "#1c2b4d",
  wallpaperColor: "#dfe4ec",
  notchOpacity: 100,
  warmNight: false,
  warmNightStrength: 35,
  headerClock: true,
  clock24h: true,
  clockSize: "normal",
  clockBold: false,
  clockWithActivities: true,
  capsLockMark: true,
  aiUsageMark: true,
  idleClock: "time",
  compactMiddle: "time",
  compactClockStyle: "standard",
  compactClockColor: "theme",
  idleLeft: "weather",
  idleRight: "date",

  liveActivity: true,
  liveRotate: true,
  liveSources: {
    media: true,
    pomodoro: true,
    timer: true,
    todo: true,
    calendar: true,
    prayer: true,
    system: false,
  },
  mediaEnabled: true,
  lyricsEnabled: true,
  lyricsPronunciation: true,
  lyricSources: LYRIC_SOURCES,
  lyricsLayout: "inline",
  lyricsOffsetMs: 0,
  lyricsDictionaryChoice: "unset",
  lyricsLongLines: "widen",
  lyricsTextSize: "normal",
  lyricsBold: true,
  lyricsArtBg: 0,
  fxKaraoke: true,
  colorGlow: true,
  visualizer: true,
  visualizerStyle: "bars",
  hoverMediaControls: true,
  sneakPeek: true,
  musicProgress: true,
  hudStyle: "inline",

  modules: ALL_MODULE_IDS.map((id) => ({ id, on: true })),
  defaultTab: "home",
  seenModules: [],
  shelfEnabled: true,
  clipboardHistory: true,
  statsEnabled: true,
  tempEnabled: true,
  fpsCounter: false,
  healthEyeBreaks: false,
  bluetoothEnabled: true,
  batteryEnabled: true,
  showBatteryPercent: true,
  batteryStyle: "bar",
  notifEnabled: true,
  notifFollowDnd: true,
  notifSeconds: 10,
  mirrorEnabled: true,
  mirrorShape: "rounded",
  dashboardWidgets: ["weather", "toggles", "launcher", "nextevent"],

  catEnabled: true,
  catLook: "cat",
  catColor: "ginger",
  catSide: "right",
  catSize: 76,
  catOpacity: 100,
  catSleep: true,
  catHideWhenOpen: false,
  catAutoHide: false,
  catChat: true,
  catSkin: { idle: null, sleep: null, talk: null, at: 0 },
  catFreePos: null,

  prayerEnabled: true,
  prayerBefore: 15,
  prayerBackground: "animated",
  prayerLocation: { name: "Bandung", lat: -6.91, lon: 107.61, tz: "Asia/Jakarta" },
  weatherUnit: "celsius",
  pomoWork: 25,
  pomoShort: 5,
  pomoLong: 15,
  pomoCycles: 4,
  pomoAutoBreak: false,
  pomoAutoWork: false,
  pomoSound: true,
  focusSound: "off",
  focusSoundVolume: 70,
  focusSoundBreaks: false,
  timerPresets: [5, 10, 15, 25, 45],
  timerRemember: true,
  timerThenBreak: false,
  todoLateMinutes: 0,
  todoTrashDays: 7,
  wakeTime: "07:00",
  bedTime: "23:00",
  aiUsageClaude: true,
  aiUsageCodex: true,
  worldClocks: [
    { name: "London", tz: "Europe/London" },
    { name: "Tokyo", tz: "Asia/Tokyo" },
    { name: "New York", tz: "America/New_York" },
  ],
  userName: "Alex",

  displayMonitor: null,
  displayOffset: 0,
  hideFullscreen: true,
  hideMaximized: false,
};

function mergeModules(saved?: ModuleConfig[]): ModuleConfig[] {
  if (!Array.isArray(saved) || saved.length === 0) {
    return DEFAULT_SETTINGS.modules.map((m) => ({ ...m }));
  }
  const map = new Map<string, boolean>();
  for (const item of saved) {
    if (item && typeof item.id === "string") {
      map.set(item.id, Boolean(item.on));
    }
  }
  const ordered: ModuleConfig[] = [];
  for (const item of saved) {
    if (ALL_MODULE_IDS.includes(item.id)) {
      ordered.push({ id: item.id, on: Boolean(item.on) });
    }
  }
  for (const id of ALL_MODULE_IDS) {
    if (!map.has(id)) {
      ordered.push({ id, on: true });
    }
  }
  return ordered;
}

export function cleanTimerPresets(list: unknown): number[] {
  if (!Array.isArray(list)) return [...DEFAULT_SETTINGS.timerPresets];
  const unique = new Set<number>();
  for (const raw of list) {
    const m = Math.round(Number(raw));
    if (Number.isFinite(m) && m >= 1 && m <= 600) {
      unique.add(m);
    }
  }
  return Array.from(unique)
    .sort((a, b) => a - b)
    .slice(0, 8);
}

const VALID_LOOKS = new Set<LookKind>([
  "black",
  "color",
  "wallpaper",
  "glass",
  "blur",
  "dock",
  "clear",
]);

const VALID_DOCK_STYLES = new Set<DockStyleKind>([
  "black",
  "white",
  "clear",
  "frosted",
  "midnight",
  "wallpaper",
]);

function loadInitialSettings(): TonznookSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<TonznookSettings> & {
      positionMode?: string;
      notchShadow?: boolean | NotchShadowMode;
      notchLayout?: string;
      notchLook?: string;
      dockStyle?: string;
      homeLyrics?: unknown;
      lyricsSecondLine?: unknown;
    };
    delete parsed.homeLyrics;
    delete parsed.lyricsSecondLine;
    const notchLayout: NotchLayoutStyle =
      parsed.notchLayout === "bento" ? "bento" : "classic";
    const positionMode: PositionMode =
      parsed.positionMode === "floating" || parsed.positionMode === "line"
        ? parsed.positionMode
        : "anchored";
    const notchShadow: NotchShadowMode =
      parsed.notchShadow === "opening" || parsed.notchShadow === "off" || parsed.notchShadow === "always"
        ? parsed.notchShadow
        : parsed.notchShadow === false
          ? "off"
          : "always";
    const notchLook: LookKind =
      typeof parsed.notchLook === "string" && VALID_LOOKS.has(parsed.notchLook as LookKind)
        ? (parsed.notchLook as LookKind)
        : DEFAULT_SETTINGS.notchLook;
    const dockStyle: DockStyleKind =
      typeof parsed.dockStyle === "string" && VALID_DOCK_STYLES.has(parsed.dockStyle as DockStyleKind)
        ? (parsed.dockStyle as DockStyleKind)
        : DEFAULT_SETTINGS.dockStyle;
    const wallpaperColor =
      typeof parsed.wallpaperColor === "string" && /^#[0-9a-fA-F]{6}$/.test(parsed.wallpaperColor)
        ? parsed.wallpaperColor
        : DEFAULT_SETTINGS.wallpaperColor;
    const catLook: BuddyLook =
      parsed.catLook === "cat" ||
      parsed.catLook === "dog" ||
      parsed.catLook === "owl" ||
      parsed.catLook === "image"
        ? parsed.catLook
        : DEFAULT_SETTINGS.catLook;
    const catSide: BuddySide =
      parsed.catSide === "left" ||
      parsed.catSide === "center" ||
      parsed.catSide === "right" ||
      parsed.catSide === "free"
        ? parsed.catSide
        : DEFAULT_SETTINGS.catSide;
    const catSkin: BuddySkinMeta =
      parsed.catSkin && typeof parsed.catSkin === "object"
        ? {
            idle: typeof parsed.catSkin.idle === "string" ? parsed.catSkin.idle : null,
            sleep: typeof parsed.catSkin.sleep === "string" ? parsed.catSkin.sleep : null,
            talk: typeof parsed.catSkin.talk === "string" ? parsed.catSkin.talk : null,
            at: typeof parsed.catSkin.at === "number" ? parsed.catSkin.at : 0,
          }
        : { ...DEFAULT_SETTINGS.catSkin };
    const catFreePos: BuddyFreePos | null =
      parsed.catFreePos &&
      typeof parsed.catFreePos.x === "number" &&
      typeof parsed.catFreePos.y === "number"
        ? { x: parsed.catFreePos.x, y: parsed.catFreePos.y }
        : null;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      compactMiddle: parsed.compactMiddle === "face" ? "face" : "time",
      compactClockStyle: normalizeCompactClockStyle(parsed.compactClockStyle),
      compactClockColor: normalizeCompactClockColor(parsed.compactClockColor),
      lyricsPronunciation: parsed.lyricsPronunciation !== false,
      lyricsOffsetMs: typeof parsed.lyricsOffsetMs === "number" && Number.isFinite(parsed.lyricsOffsetMs)
        ? Math.max(-5000, Math.min(5000, Math.round(parsed.lyricsOffsetMs))) : 0,
      lyricsDictionaryChoice: parsed.lyricsDictionaryChoice === "attempted" ||
        parsed.lyricsDictionaryChoice === "enabled" || parsed.lyricsDictionaryChoice === "disabled"
        ? parsed.lyricsDictionaryChoice : "unset",
      lyricSources: Array.isArray(parsed.lyricSources)
        ? LYRIC_SOURCES.filter((source) => parsed.lyricSources?.includes(source))
        : LYRIC_SOURCES,
      catLook,
      catSide,
      catSkin,
      catFreePos,
      positionMode,
      notchLayout,
      notchShadow,
      notchLook,
      dockStyle,
      wallpaperColor,
      prayerBackground:
        parsed.prayerBackground === "static" || parsed.prayerBackground === "off"
          ? parsed.prayerBackground
          : DEFAULT_SETTINGS.prayerBackground,
      liveSources: {
        ...DEFAULT_SETTINGS.liveSources,
        ...(parsed.liveSources ?? {}),
      },
      prayerLocation: {
        ...DEFAULT_SETTINGS.prayerLocation,
        ...(parsed.prayerLocation ?? {}),
      },
      modules: mergeModules(parsed.modules),
      dashboardWidgets: Array.isArray(parsed.dashboardWidgets) && parsed.dashboardWidgets.length === 4
        ? parsed.dashboardWidgets
        : DEFAULT_SETTINGS.dashboardWidgets,
      worldClocks: Array.isArray(parsed.worldClocks)
        ? parsed.worldClocks
        : DEFAULT_SETTINGS.worldClocks,
      seenModules: Array.isArray(parsed.seenModules)
        ? parsed.seenModules
        : DEFAULT_SETTINGS.seenModules,
      timerPresets: Array.isArray(parsed.timerPresets)
        ? cleanTimerPresets(parsed.timerPresets)
        : [...DEFAULT_SETTINGS.timerPresets],
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let currentSettings: TonznookSettings = loadInitialSettings();
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) {
      currentSettings = loadInitialSettings();
      emit();
    }
  });
}

function persist(next: TonznookSettings) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in restricted sandboxes.
  }
}

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

export function getSettings(): TonznookSettings {
  return currentSettings;
}

export function updateSettings(patch: Partial<TonznookSettings>): TonznookSettings {
  currentSettings = {
    ...currentSettings,
    ...patch,
    compactClockStyle: "compactClockStyle" in patch
      ? normalizeCompactClockStyle(patch.compactClockStyle)
      : currentSettings.compactClockStyle,
    compactClockColor: "compactClockColor" in patch
      ? normalizeCompactClockColor(patch.compactClockColor)
      : currentSettings.compactClockColor,
    liveSources: patch.liveSources
      ? { ...currentSettings.liveSources, ...patch.liveSources }
      : currentSettings.liveSources,
    prayerLocation: patch.prayerLocation
      ? { ...currentSettings.prayerLocation, ...patch.prayerLocation }
      : currentSettings.prayerLocation,
    timerPresets: patch.timerPresets
      ? cleanTimerPresets(patch.timerPresets)
      : currentSettings.timerPresets,
  };
  persist(currentSettings);
  emit();
  return currentSettings;
}

export function resetSettings(): TonznookSettings {
  currentSettings = {
    ...DEFAULT_SETTINGS,
    modules: DEFAULT_SETTINGS.modules.map((m) => ({ ...m })),
    liveSources: { ...DEFAULT_SETTINGS.liveSources },
    prayerLocation: { ...DEFAULT_SETTINGS.prayerLocation },
    worldClocks: DEFAULT_SETTINGS.worldClocks.map((w) => ({ ...w })),
    dashboardWidgets: [...DEFAULT_SETTINGS.dashboardWidgets],
    seenModules: [...DEFAULT_SETTINGS.seenModules],
    timerPresets: [...DEFAULT_SETTINGS.timerPresets],
    catSkin: { ...DEFAULT_SETTINGS.catSkin },
  };
  persist(currentSettings);
  emit();
  return currentSettings;
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSettings(): TonznookSettings {
  return useSyncExternalStore(subscribeSettings, getSettings, getSettings);
}
