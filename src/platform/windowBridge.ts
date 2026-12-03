import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { openUrl } from "@tauri-apps/plugin-opener";

export interface HitRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FrostRect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  alpha: number;
  floating?: boolean;
}

export interface FrostStatus {
  on: boolean;
  shaped: boolean;
}

export interface MonitorInfo {
  name: string;
  primary: boolean;
  width: number;
  height: number;
}

export interface DisplayConfig {
  monitor: string | null;
  offset: number;
  hideFullscreen: boolean;
  hideMaximized: boolean;
}

export const isNative =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const noopUnlisten: UnlistenFn = () => {};

export interface BuddyHit {
  rect: HitRect;
  keepsHover: boolean;
}

export interface DockHit {
  rect: HitRect;
  activeTop: number | null;
}

export type DockZone = "below" | "body" | "outside";
export type HoverZone = "notch" | "activity" | "outside";

export interface HitRegions {
  rect: HitRect;
  buddy: BuddyHit | null;
  dock: DockHit | null;
  activityRects: HitRect[];
  hoverRect?: HitRect;
}

let nextHitRevision = Math.floor(performance.timeOrigin * 1000);

export async function setHitRect(
  regions: HitRegions,
  frost: FrostRect | null,
  pageW?: number,
): Promise<void> {
  if (!isNative) return;
  await invoke("set_hit_rect", {
    regions: { ...regions, revision: ++nextHitRevision },
    frost,
    pageW: pageW ?? null,
  });
}

export async function getFrostState(): Promise<FrostStatus> {
  if (!isNative) return { on: false, shaped: false };
  return invoke<FrostStatus>("frost_state");
}

export async function setPinned(pinned: boolean): Promise<void> {
  if (!isNative) return;
  await invoke("set_pinned", { pinned });
}

export async function keyboardFocus(focus: boolean): Promise<void> {
  if (!isNative) return;
  await invoke("keyboard_focus", { focus });
}

export async function setArrows(want: boolean): Promise<void> {
  if (!isNative) return;
  await invoke("notch_arrows", { want });
}

export async function setMemoryLow(low: boolean): Promise<void> {
  if (!isNative) return;
  await invoke("memory_low", { low });
}

export async function displayMonitors(): Promise<MonitorInfo[]> {
  if (!isNative) {
    return [
      {
        name: "Browser Preview",
        primary: true,
        width: typeof window !== "undefined" ? window.screen.width : 1920,
        height: typeof window !== "undefined" ? window.screen.height : 1080,
      },
    ];
  }
  return invoke<MonitorInfo[]>("display_monitors");
}

export async function displayApply(config: DisplayConfig): Promise<void> {
  if (!isNative) return;
  await invoke("display_apply", { config });
}

export function watchDesktopCenter(onCenter: (center: number) => void): UnlistenFn {
  if (!isNative) return noopUnlisten;
  const current = getCurrentWindow();
  let stopped = false;
  let revision = 0;
  const unlisteners: UnlistenFn[] = [];
  const measure = async () => {
    const request = ++revision;
    const [monitor, origin] = await Promise.all([currentMonitor(), current.innerPosition()]);
    if (!stopped && request === revision && monitor && monitor.scaleFactor > 0) {
      onCenter((monitor.position.x + monitor.size.width / 2 - origin.x) / monitor.scaleFactor);
    }
  };
  const refresh = () => void measure().catch((error) => {
    if (!stopped) console.error("[tonznook] Could not measure desktop center", error);
  });
  const register = async (listener: Promise<UnlistenFn>) => {
    const cleanup = await listener;
    if (stopped) cleanup();
    else unlisteners.push(cleanup);
  };
  refresh();
  void Promise.all([register(current.onMoved(refresh)), register(current.onScaleChanged(refresh))])
    .then(() => { if (!stopped) refresh(); })
    .catch((error) => { if (!stopped) console.error("[tonznook] Could not watch desktop center", error); });
  return () => {
    stopped = true;
    unlisteners.forEach((cleanup) => cleanup());
  };
}

export async function onNativeHover(
  cb: (zone: HoverZone) => void,
): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen<HoverZone>("notch://hover", (event) => cb(event.payload));
}

export async function onNativeDockMotion(
  cb: (zone: DockZone) => void,
): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen<DockZone>("notch://dock-motion", (event) => cb(event.payload));
}

export async function onNativeBlur(cb: () => void): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return getCurrentWindow().onFocusChanged(({ payload: focused }) => {
    if (!focused) cb();
  });
}

export async function onShortcut(cb: () => void): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen("notch://shortcut", () => cb());
}

export async function onNativeArrow(
  cb: (dir: -1 | 1) => void,
): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen<number>("notch://arrow", (event) =>
    cb(event.payload < 0 ? -1 : 1),
  );
}

export async function onTrayOpen(cb: () => void): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen("notch://open", () => cb());
}

export async function onNotchVisibilityChanged(
  cb: (visible: boolean) => void,
): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  let received = false;
  const unlisten = await listen<boolean>("notch://visibility", ({ payload }) => {
    received = true;
    cb(payload);
  });
  try {
    const visible = await getCurrentWindow().isVisible();
    if (!received) cb(visible);
  } catch (error) {
    console.error("[tonznook] Could not read notch visibility", error);
  }
  return unlisten;
}

export async function onFullscreenChanged(
  cb: (fullscreen: boolean) => void,
): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen<boolean>("notch://fullscreen", ({ payload }) => cb(payload));
}

export type FaceCoverage = "desktop" | "maximized" | "fullscreen";

export interface FacePointer {
  x: number;
  y: number;
  pressed: boolean;
  moved: boolean;
}

type NativeFacePointer = Omit<FacePointer, "moved"> & {
  session: number;
  scale: number;
  screen: [number, number];
};
let nextFaceSession = Math.floor(performance.timeOrigin * 1000);

export function subscribeFaceInput(
  onPointer: (pointer: FacePointer) => void,
  onCoverage: (coverage: FaceCoverage) => void,
): UnlistenFn {
  if (!isNative) {
    const move = (event: PointerEvent) => {
      onPointer({ x: event.clientX, y: event.clientY, pressed: event.buttons !== 0, moved: true });
    };
    const previewCoverage = (event: Event) => {
      const { detail } = event as CustomEvent<FaceCoverage>;
      if (detail === "desktop" || detail === "maximized" || detail === "fullscreen") {
        onCoverage(detail);
      }
    };
    onCoverage("desktop");
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("tonznook:preview-face-coverage", previewCoverage);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("tonznook:preview-face-coverage", previewCoverage);
    };
  }

  const view = getCurrentWebviewWindow();
  const session = ++nextFaceSession * 2;
  let active = true;
  let lastScreen: NativeFacePointer["screen"] | undefined;
  const unlisteners: UnlistenFn[] = [];
  const register = async (listener: Promise<UnlistenFn>) => {
    const unlisten = await listener;
    if (active) unlisteners.push(unlisten);
    else unlisten();
  };
  const stop = () => {
    if (!active) return;
    active = false;
    unlisteners.splice(0).forEach((unlisten) => unlisten());
    void invoke("set_face_sampling", { revision: session + 1 }).catch(console.error);
  };
  void Promise.all([
    register(view.listen<NativeFacePointer>("notch://face-cursor", ({ payload }) => {
      if (active && payload.session === session && payload.scale > 0) {
        const moved = lastScreen !== undefined &&
          (lastScreen[0] !== payload.screen[0] || lastScreen[1] !== payload.screen[1]);
        lastScreen = payload.screen;
        onPointer({ x: payload.x / payload.scale, y: payload.y / payload.scale, pressed: payload.pressed, moved });
      }
    })),
    register(view.listen<{ session: number; coverage: FaceCoverage }>("notch://face-coverage", ({ payload }) => {
      if (active && payload.session === session) onCoverage(payload.coverage);
    })),
  ]).then(() => {
    if (active) return invoke("set_face_sampling", { revision: session });
  }).catch((error) => {
    console.error("[tonznook] Could not subscribe to Face input", error);
    stop();
  });
  return stop;
}

export async function onDisplayConfigChanged(
  cb: (config: DisplayConfig) => void,
): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen<DisplayConfig>("notch://display-config", (event) =>
    cb(event.payload),
  );
}

export interface CatSkinMeta {
  idle: string | null;
  sleep: string | null;
  talk: string | null;
  at: number;
}

export interface CatSkinUrls {
  idle: string | null;
  sleep: string | null;
  talk: string | null;
}

export interface CatSkinBundle {
  meta: CatSkinMeta;
  urls: CatSkinUrls;
}

export type CatSkinSlot = "idle" | "sleep" | "talk";

export interface CatPlacePayload {
  x: number;
  y: number;
  winX: number;
  winY: number;
  side: "left" | "right";
  up: boolean;
  area: {
    left: number;
    top: number;
    w: number;
    h: number;
  };
}

export interface CatRelayEvent {
  kind: string;
  payload?: unknown;
}

const SKIN_EVENT = "tonznook:cat-skin";
const browserSkinMemory: CatSkinBundle = {
  meta: { idle: null, sleep: null, talk: null, at: 0 },
  urls: { idle: null, sleep: null, talk: null },
};

function openSkinDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open("tonznook_catskin", 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("skins")) {
        req.result.createObjectStore("skins");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function readBrowserSkins(): Promise<CatSkinBundle> {
  const db = await openSkinDb();
  if (!db) {
    return {
      meta: { ...browserSkinMemory.meta },
      urls: { ...browserSkinMemory.urls },
    };
  }
  return new Promise((resolve) => {
    const tx = db.transaction("skins", "readonly");
    const req = tx.objectStore("skins").get("bundle");
    req.onsuccess = () => {
      const val = req.result as CatSkinBundle | undefined;
      resolve(
        val ?? {
          meta: { idle: null, sleep: null, talk: null, at: 0 },
          urls: { idle: null, sleep: null, talk: null },
        },
      );
    };
    req.onerror = () =>
      resolve({
        meta: { ...browserSkinMemory.meta },
        urls: { ...browserSkinMemory.urls },
      });
  });
}

async function writeBrowserSkins(bundle: CatSkinBundle): Promise<void> {
  browserSkinMemory.meta = { ...bundle.meta };
  browserSkinMemory.urls = { ...bundle.urls };
  const db = await openSkinDb();
  if (db) {
    await new Promise<void>((resolve) => {
      const tx = db.transaction("skins", "readwrite");
      tx.objectStore("skins").put(bundle, "bundle");
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SKIN_EVENT, { detail: bundle }));
  }
}

export function getWindowLabel(): string {
  if (typeof window === "undefined") return "notch";
  const params = new URLSearchParams(window.location.search);
  if (params.get("window") === "cat") return "cat";
  if (isNative) {
    try {
      return getCurrentWindow().label;
    } catch {
      return "notch";
    }
  }
  return "notch";
}

export async function catSkinSave(
  slot: CatSkinSlot,
  dataBase64: string,
): Promise<CatSkinBundle> {
  if (!isNative) {
    const current = await readBrowserSkins();
    const next: CatSkinBundle = {
      meta: { ...current.meta, [slot]: slot, at: Date.now() },
      urls: { ...current.urls, [slot]: dataBase64 },
    };
    await writeBrowserSkins(next);
    return next;
  }
  return invoke<CatSkinBundle>("cat_skin_save", {
    slot,
    dataBase64,
  });
}

export async function catSkinClear(
  slot?: CatSkinSlot | "all",
): Promise<CatSkinBundle> {
  if (!isNative) {
    const current = await readBrowserSkins();
    const next: CatSkinBundle =
      !slot || slot === "all"
        ? {
            meta: { idle: null, sleep: null, talk: null, at: 0 },
            urls: { idle: null, sleep: null, talk: null },
          }
        : {
            meta: { ...current.meta, [slot]: null, at: Date.now() },
            urls: { ...current.urls, [slot]: null },
          };
    if (!next.meta.idle && !next.meta.sleep && !next.meta.talk) {
      next.meta.at = 0;
    }
    await writeBrowserSkins(next);
    return next;
  }
  return invoke<CatSkinBundle>("cat_skin_clear", { slot: slot ?? "all" });
}

export async function catSkinData(): Promise<CatSkinBundle> {
  if (!isNative) return readBrowserSkins();
  return invoke<CatSkinBundle>("cat_skin_data");
}

export async function onCatSkinChanged(
  cb: (bundle: CatSkinBundle) => void,
): Promise<UnlistenFn> {
  if (!isNative) {
    if (typeof window === "undefined") return noopUnlisten;
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<CatSkinBundle>).detail;
      if (detail) cb(detail);
    };
    window.addEventListener(SKIN_EVENT, handler);
    return () => window.removeEventListener(SKIN_EVENT, handler);
  }
  return listen<CatSkinBundle>("cat://skin", (event) => cb(event.payload));
}

export async function catFreeCmd<T = unknown>(
  action: "sync" | "hit" | "drag" | "ready" | "send" | "open" | "undo" | "confirm" | "poni" | "chat",
  payload?: unknown,
): Promise<T | null> {
  if (!isNative) return null;
  try {
    return (await invoke<T | null>("cat_free", { action, payload: payload ?? null })) ?? null;
  } catch (err) {
    console.error("[tonznook] cat_free failed:", action, err);
    return null;
  }
}

export async function onCatPlace(
  cb: (place: CatPlacePayload) => void,
): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen<CatPlacePayload>("cat://place", (event) => cb(event.payload));
}

export async function onCatPoni(
  cb: (payload: unknown) => void,
): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen<unknown>("cat://poni", (event) => cb(event.payload));
}

export async function onCatRelay(
  cb: (relay: CatRelayEvent) => void,
): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen<CatRelayEvent>("cat://relay", (event) => cb(event.payload));
}

export async function onCatNeedSync(cb: () => void): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen("cat://need-sync", () => cb());
}

export async function onCatDragEnd(cb: () => void): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen("cat://drag-end", () => cb());
}

export async function onFrostChanged(
  cb: (status: FrostStatus) => void,
): Promise<UnlistenFn> {
  if (!isNative) return noopUnlisten;
  return listen<FrostStatus>("notch://frost", (event) => cb(event.payload));
}

export async function openExternal(url: string): Promise<void> {
  const clean = url.trim();
  if (!clean) return;
  if (isNative) {
    try {
      await openUrl(clean);
      return;
    } catch (err) {
      console.error("[tonznook] openUrl failed:", clean, err);
    }
  }
  if (typeof window !== "undefined") {
    window.open(clean, "_blank", "noopener,noreferrer");
  }
}
