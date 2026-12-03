import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  displayApply,
  displayMonitors,
  getFrostState,
  isNative,
  keyboardFocus,
  onDisplayConfigChanged,
  onFrostChanged,
  onNotchVisibilityChanged,
  onNativeArrow,
  onNativeBlur,
  onNativeHover,
  onShortcut,
  onTrayOpen,
  setArrows as syncNativeArrows,
  setHitRect,
  setMemoryLow,
  setPinned as syncNativePinned,
  type DisplayConfig,
  type FrostRect,
  type FrostStatus,
  type HitRect,
  type HitRegions,
  type HoverZone,
  type DockHit,
  type MonitorInfo,
} from "../platform/windowBridge";
import {
  updateSettings,
  useSettings,
  type ModuleId,
} from "../settings/store";
import {
  computeTargetHitRect,
  type NotchLayout,
  type NotchMode,
} from "./geometry";

export type SpecialPageId = "notifs" | "support" | "drop" | "snap" | "settings";
export type ActivePageId = ModuleId | SpecialPageId;
export type BentoNetworkSubView = "monitor" | "radar" | "bluetooth" | "speed";

export const SPECIAL_PAGES: readonly SpecialPageId[] = [
  "notifs",
  "support",
  "drop",
  "snap",
  "settings",
];

const LEAVE_GRACE_MS = 320;
const PEEK_GAP_GRACE_MS = 140;
const PEEK_FADE_MS = 85;
const PEEK_PAUSE_MS = 70;
const PEEK_REVEAL_MS = 190;
type PeekTransition = "idle" | "out" | "prepare" | "in";
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const readReducedMotion = () => window.matchMedia(reducedMotionQuery).matches;
function subscribeReducedMotion(listener: () => void) {
  const preference = window.matchMedia(reducedMotionQuery);
  preference.addEventListener("change", listener);
  return () => preference.removeEventListener("change", listener);
}
const SETTLE_GUARD_MS = 500;
const RESUME_MS = 60_000;
const IDLE_MEMORY_LOW_MS = 20_000;
const SHORTCUT_AUTO_CLOSE_MS = 5000;

export interface NotchStateOptions {
  orderedEnabledTabs: ModuleId[];
  onHoverEnter?: () => void;
  onHoverLeave?: () => void;
}

export function useNotchState(options: NotchStateOptions) {
  const { orderedEnabledTabs, onHoverEnter, onHoverLeave } = options;

  const settings = useSettings();

  const [mode, setMode] = useState<NotchMode>("closed");
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, readReducedMotion);
  const [peekTransition, setPeekTransition] = useState<PeekTransition>("idle");
  const peekTransitionRef = useRef<PeekTransition>("idle");
  const transitionHoverRect = useRef<HitRect | undefined>(undefined);
  const [hovering, setHovering] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [tucked, setTucked] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [openedByShortcut, setOpenedByShortcut] = useState(false);
  const [isFullscreenHidden, setIsFullscreenHidden] = useState(false);
  const [frostStatus, setFrostStatus] = useState<FrostStatus>(() =>
    isNative ? { on: true, shaped: true } : { on: false, shaped: false },
  );
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [activeTab, setActiveTabState] = useState<ModuleId>(settings.defaultTab);
  const [bentoNetworkView, setBentoNetworkView] = useState<BentoNetworkSubView | null>(null);
  const [specialPage, setSpecialPage] = useState<SpecialPageId | null>(null);
  const [settingsSection, setSettingsSection] = useState<
    "position" | "look" | "modules" | "pomodoro" | "display"
  >("position");

  const holdsRef = useRef<Set<string>>(new Set());
  const [holdsCount, setHoldsCount] = useState(0);

  const modeRef = useRef(mode);
  const hoveringRef = useRef(hovering);
  const hoverZoneRef = useRef<HoverZone>("outside");
  const lastRegionsRef = useRef<HitRegions | null>(null);
  const pinnedRef = useRef(pinned);
  const inputFocusedRef = useRef(inputFocused);
  const holdsCountRef = useRef(holdsCount);
  const openedByShortcutRef = useRef(openedByShortcut);
  const activeTabRef = useRef(activeTab);
  const specialPageRef = useRef(specialPage);
  const orderedTabsRef = useRef(orderedEnabledTabs);
  const settingsRef = useRef(settings);
  const tuckedRef = useRef(tucked);
  const preventAutoOpenRef = useRef(false);
  const onHoverEnterRef = useRef(onHoverEnter);
  const onHoverLeaveRef = useRef(onHoverLeave);

  modeRef.current = mode;
  pinnedRef.current = pinned;
  inputFocusedRef.current = inputFocused;
  holdsCountRef.current = holdsCount;
  openedByShortcutRef.current = openedByShortcut;
  activeTabRef.current = activeTab;
  specialPageRef.current = specialPage;
  orderedTabsRef.current = orderedEnabledTabs;
  settingsRef.current = settings;
  tuckedRef.current = tucked;
  onHoverEnterRef.current = onHoverEnter;
  onHoverLeaveRef.current = onHoverLeave;

  const dwellTimerRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const shortcutCloseTimerRef = useRef<number | null>(null);
  const memoryTimerRef = useRef<number | null>(null);
  const closedAtRef = useRef<number>(Date.now());
  const settleUntilRef = useRef<number>(0);
  const lastArrowAtRef = useRef<number>(0);
  const lastArrowsWantedRef = useRef<boolean>(false);

  const activePage: ActivePageId = specialPage ?? activeTab;

  const clearDwellTimer = useCallback(() => {
    if (dwellTimerRef.current !== null) {
      window.clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
  }, []);

  const updatePeekTransition = useCallback((phase: PeekTransition) => {
    peekTransitionRef.current = phase;
    if (phase === "idle") transitionHoverRect.current = undefined;
    setPeekTransition(phase);
  }, []);

  const clearLeaveTimer = useCallback(() => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  }, []);

  const clearShortcutCloseTimer = useCallback(() => {
    if (shortcutCloseTimerRef.current !== null) {
      window.clearTimeout(shortcutCloseTimerRef.current);
      shortcutCloseTimerRef.current = null;
    }
  }, []);

  const stayUntilVisit = useCallback(() => {
    settleUntilRef.current = Date.now() + SETTLE_GUARD_MS;
  }, []);

  const refreshMonitors = useCallback(async () => {
    try {
      const list = await displayMonitors();
      setMonitors(list);
      if (settingsRef.current.displayMonitor === null && list.length > 0) {
        const primary = list.find((m) => m.primary) ?? list[0];
        updateSettings({ displayMonitor: primary.name });
      }
    } catch {
      // Ignore transient startup IPC errors.
    }
  }, []);

  const markTabSeen = useCallback((id: ModuleId) => {
    const cur = settingsRef.current;
    if (!cur.seenModules.includes(id)) {
      updateSettings({ seenModules: [...cur.seenModules, id] });
    }
  }, []);

  const closeNotch = useCallback(() => {
    updatePeekTransition("idle");
    clearDwellTimer();
    clearLeaveTimer();
    clearShortcutCloseTimer();
    if (modeRef.current !== "closed") {
      closedAtRef.current = Date.now();
    }
    setPinned(false);
    setInputFocused(false);
    setOpenedByShortcut(false);
    setSpecialPage(null);
    setMode("closed");
    void keyboardFocus(false);
  }, [clearDwellTimer, clearLeaveTimer, clearShortcutCloseTimer, updatePeekTransition]);

  const scheduleShortcutClose = useCallback(() => {
    clearShortcutCloseTimer();
    shortcutCloseTimerRef.current = window.setTimeout(() => {
      shortcutCloseTimerRef.current = null;
      if (
        openedByShortcutRef.current &&
        modeRef.current === "open" &&
        !hoveringRef.current &&
        !inputFocusedRef.current &&
        !pinnedRef.current &&
        holdsCountRef.current === 0
      ) {
        closeNotch();
      }
    }, SHORTCUT_AUTO_CLOSE_MS);
  }, [clearShortcutCloseTimer, closeNotch]);

  const openNotch = useCallback(
    (opts?: {
      tab?: ModuleId;
      page?: SpecialPageId;
      section?: "position" | "look" | "modules" | "pomodoro" | "display";
      takeFocus?: boolean;
      viaShortcut?: boolean;
      revealAfterFade?: boolean;
    }) => {
      updatePeekTransition(opts?.revealAfterFade ? "in" : "idle");
      clearDwellTimer();
      clearLeaveTimer();
      clearShortcutCloseTimer();
      stayUntilVisit();
      setTucked(false);

      if (opts?.viaShortcut) {
        setOpenedByShortcut(true);
      }

      if (
        modeRef.current === "closed" &&
        Date.now() - closedAtRef.current > RESUME_MS &&
        !opts?.tab &&
        !opts?.page
      ) {
        setActiveTabState(settingsRef.current.defaultTab);
        setBentoNetworkView(null);
        setSpecialPage(null);
      }

      if (opts?.page) {
        setSpecialPage(opts.page);
        if (opts.page === "settings" && opts.section) {
          setSettingsSection(opts.section);
        }
      } else if (opts?.tab) {
        setSpecialPage(null);
        setActiveTabState(opts.tab);
        setBentoNetworkView(null);
        markTabSeen(opts.tab);
      } else if (modeRef.current === "closed") {
        markTabSeen(activeTabRef.current);
      }

      setMode("open");
      void refreshMonitors();
      if (opts?.takeFocus) {
        void keyboardFocus(true);
      }
      if (opts?.viaShortcut) {
        scheduleShortcutClose();
      }
    },
    [
      clearDwellTimer,
      clearLeaveTimer,
      clearShortcutCloseTimer,
      markTabSeen,
      refreshMonitors,
      scheduleShortcutClose,
      stayUntilVisit,
      updatePeekTransition,
    ],
  );

  const selectTab = useCallback(
    (tab: ModuleId) => {
      stayUntilVisit();
      setSpecialPage(null);
      setActiveTabState(tab);
      setBentoNetworkView(null);
      markTabSeen(tab);
      if (modeRef.current !== "open") {
        openNotch({ tab });
      }
    },
    [markTabSeen, openNotch, stayUntilVisit],
  );

  const stepTab = useCallback(
    (dir: -1 | 1) => {
      if (modeRef.current !== "open" || inputFocusedRef.current) {
        return;
      }
      if (
        specialPageRef.current === "drop" ||
        specialPageRef.current === "snap" ||
        specialPageRef.current === "settings"
      ) {
        return;
      }
      if (openedByShortcutRef.current) {
        scheduleShortcutClose();
      }
      // Poni `arrowTab`: from notifs/support special pages, return to the active tab first.
      if (specialPageRef.current !== null) {
        setSpecialPage(null);
        return;
      }
      const tabs = orderedTabsRef.current;
      const curIdx = tabs.indexOf(activeTabRef.current);
      const nextIdx = curIdx + dir;
      if (curIdx >= 0 && nextIdx >= 0 && nextIdx < tabs.length) {
        selectTab(tabs[nextIdx]);
      }
    },
    [scheduleShortcutClose, selectTab],
  );

  const openSpecialPage = useCallback(
    (
      page: SpecialPageId,
      section?: "position" | "look" | "modules" | "pomodoro" | "display",
    ) => {
      stayUntilVisit();
      if (modeRef.current === "open" && specialPageRef.current === page && !section) {
        setSpecialPage(null);
        return;
      }
      if (page === "settings" && section) {
        setSettingsSection(section);
      }
      if (modeRef.current !== "open") {
        openNotch({ page, section, takeFocus: page === "settings" });
      } else {
        setSpecialPage(page);
      }
    },
    [openNotch, stayUntilVisit],
  );

  const togglePinned = useCallback(() => {
    setPinned((p) => !p);
  }, []);

  const toggleTucked = useCallback(() => {
    clearDwellTimer();
    clearLeaveTimer();
    setPinned(false);
    setSpecialPage(null);
    setMode("closed");
    setTucked((prev) => !prev);
    void keyboardFocus(false);
  }, [clearDwellTimer, clearLeaveTimer]);

  const holdOpen = useCallback((id: string) => {
    if (!holdsRef.current.has(id)) {
      holdsRef.current.add(id);
      setHoldsCount(holdsRef.current.size);
    }
  }, []);

  const releaseHold = useCallback((id: string) => {
    if (holdsRef.current.delete(id)) {
      setHoldsCount(holdsRef.current.size);
    }
  }, []);

  const updateDisplayConfig = useCallback((patch: Partial<DisplayConfig>) => {
    const cur = settingsRef.current;
    const next: DisplayConfig = {
      monitor:
        patch.monitor !== undefined ? patch.monitor : cur.displayMonitor,
      offset: patch.offset !== undefined ? patch.offset : cur.displayOffset,
      hideFullscreen:
        patch.hideFullscreen !== undefined
          ? patch.hideFullscreen
          : cur.hideFullscreen,
      hideMaximized:
        patch.hideMaximized !== undefined
          ? patch.hideMaximized
          : cur.hideMaximized,
    };
    updateSettings({
      displayMonitor: next.monitor,
      displayOffset: next.offset,
      hideFullscreen: next.hideFullscreen,
      hideMaximized: next.hideMaximized,
    });
    void displayApply(next);
  }, []);

  const scheduleCloseCheck = useCallback(() => {
    clearLeaveTimer();
    const delay = Math.max(
      120,
      settingsRef.current.closeDelay || LEAVE_GRACE_MS,
    );
    leaveTimerRef.current = window.setTimeout(() => {
      leaveTimerRef.current = null;
      if (
        !hoveringRef.current &&
        !pinnedRef.current &&
        !inputFocusedRef.current &&
        holdsCountRef.current === 0 &&
        modeRef.current === "open"
      ) {
        if (Date.now() < settleUntilRef.current) {
          scheduleCloseCheck();
          return;
        }
        closeNotch();
      }
    }, delay);
  }, [clearLeaveTimer, closeNotch]);

  const syncPreventAutoOpen = useCallback(
    (prevent: boolean) => {
      preventAutoOpenRef.current = prevent;
      if (prevent) {
        clearDwellTimer();
      }
    },
    [clearDwellTimer],
  );

  const handleHoverChange = useCallback(
    (zone: HoverZone) => {
      const previous = hoverZoneRef.current;
      if (zone === previous) return;
      hoverZoneRef.current = zone;
      const nextHovering = zone !== "outside";
      hoveringRef.current = nextHovering;
      setHovering(nextHovering);
      if (nextHovering) {
        clearLeaveTimer();
        clearShortcutCloseTimer();
        if (peekTransitionRef.current !== "idle") return;
        if (zone === "notch" && modeRef.current === "closed") {
          onHoverEnterRef.current?.();
          if (settingsRef.current.positionMode === "floating" || !lastRegionsRef.current?.activityRects.length) {
            setMode("peek");
          }
        } else if (previous === "outside" && modeRef.current === "peek") {
          onHoverEnterRef.current?.();
        }
        clearDwellTimer();
        if (
          zone === "notch" &&
          modeRef.current !== "open" &&
          settingsRef.current.openOnHover &&
          !preventAutoOpenRef.current &&
          !tuckedRef.current
        ) {
          const dwell = Math.max(60, settingsRef.current.hoverDelay || 120);
          dwellTimerRef.current = window.setTimeout(() => {
            dwellTimerRef.current = null;
            if (
              hoverZoneRef.current === "notch" &&
              modeRef.current !== "open" &&
              settingsRef.current.openOnHover &&
              !preventAutoOpenRef.current &&
              !tuckedRef.current
            ) {
              const regions = lastRegionsRef.current;
              if (settingsRef.current.positionMode === "anchored" && !reducedMotion && regions?.activityRects.length) {
                const { x, y, w, h } = regions.rect;
                transitionHoverRect.current = { x: x - 10, y: y - 6, w: w + 20, h: h + 12 };
                updatePeekTransition("out");
              } else {
                openNotch();
              }
            }
          }, dwell);
        }
      } else {
        clearDwellTimer();
        onHoverLeaveRef.current?.();
        if (peekTransitionRef.current === "out" || peekTransitionRef.current === "prepare") {
          updatePeekTransition("idle");
          setMode("closed");
          return;
        }
        if (modeRef.current === "peek") {
          const endPeek = () => {
            leaveTimerRef.current = null;
            if (!hoveringRef.current && modeRef.current === "peek") {
              setMode("closed");
              void keyboardFocus(false);
            }
          };
          if (previous === "activity" || lastRegionsRef.current?.activityRects.length) {
            leaveTimerRef.current = window.setTimeout(endPeek, PEEK_GAP_GRACE_MS);
          } else {
            endPeek();
          }
        } else if (
          modeRef.current === "open" &&
          !pinnedRef.current &&
          !inputFocusedRef.current &&
          holdsCountRef.current === 0
        ) {
          scheduleCloseCheck();
        }
      }
    },
    [
      clearDwellTimer,
      clearLeaveTimer,
      clearShortcutCloseTimer,
      openNotch,
      reducedMotion,
      scheduleCloseCheck,
      updatePeekTransition,
    ],
  );

  useEffect(() => {
    if (peekTransition === "idle") return;
    if (tucked || isFullscreenHidden) {
      closeNotch();
      return;
    }
    if (reducedMotion || settings.positionMode === "floating") {
      if (peekTransition === "in") updatePeekTransition("idle");
      else if (hoverZoneRef.current === "notch" && settingsRef.current.openOnHover &&
        !preventAutoOpenRef.current) openNotch();
      else updatePeekTransition("idle");
      return;
    }
    const delay = peekTransition === "out" ? PEEK_FADE_MS
      : peekTransition === "prepare" ? PEEK_PAUSE_MS : PEEK_REVEAL_MS;
    const timer = window.setTimeout(() => {
      if (peekTransitionRef.current !== peekTransition) return;
      if (peekTransition !== "in" && (hoverZoneRef.current !== "notch" ||
        !settingsRef.current.openOnHover || preventAutoOpenRef.current)) {
        updatePeekTransition("idle");
        return;
      }
      if (peekTransition === "out") {
        updatePeekTransition("prepare");
      } else if (peekTransition === "prepare") {
        openNotch({ revealAfterFade: true });
      } else {
        updatePeekTransition("idle");
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [closeNotch, isFullscreenHidden, openNotch, peekTransition, reducedMotion, settings.positionMode, tucked, updatePeekTransition]);

  useEffect(() => {
    if (isNative || (peekTransition !== "out" && peekTransition !== "prepare")) return;
    const onMove = ({ clientX, clientY }: MouseEvent) => {
      const rect = transitionHoverRect.current;
      if (rect && (clientX < rect.x || clientX > rect.x + rect.w || clientY < rect.y || clientY > rect.y + rect.h)) {
        handleHoverChange("outside");
      }
    };
    const onLeave = () => handleHoverChange("outside");
    window.addEventListener("mousemove", onMove);
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => {
      window.removeEventListener("mousemove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, [handleHoverChange, peekTransition]);

  // Sync global Left/Right arrow interception while open (shortcut or hover, non-typing; Poni `syncArrows`).
  const wantGlobalArrows =
    mode === "open" &&
    !inputFocused &&
    specialPage !== "drop" &&
    specialPage !== "snap" &&
    specialPage !== "settings" &&
    (hovering || openedByShortcut);

  useEffect(() => {
    if (lastArrowsWantedRef.current !== wantGlobalArrows) {
      lastArrowsWantedRef.current = wantGlobalArrows;
      void syncNativeArrows(wantGlobalArrows);
    }
  }, [wantGlobalArrows]);

  useEffect(() => {
    return () => {
      if (lastArrowsWantedRef.current) {
        lastArrowsWantedRef.current = false;
        void syncNativeArrows(false);
      }
    };
  }, []);

  // Sync pinned/held state with native cursor-poller.
  useEffect(() => {
    void syncNativePinned(pinned || inputFocused || holdsCount > 0);
  }, [pinned, inputFocused, holdsCount]);

  // Idle memory trimming after 20s closed.
  useEffect(() => {
    if (memoryTimerRef.current !== null) {
      window.clearTimeout(memoryTimerRef.current);
      memoryTimerRef.current = null;
    }
    if (mode === "closed") {
      memoryTimerRef.current = window.setTimeout(() => {
        memoryTimerRef.current = null;
        if (modeRef.current === "closed") {
          void setMemoryLow(true);
        }
      }, IDLE_MEMORY_LOW_MS);
    } else {
      void setMemoryLow(false);
    }
    return () => {
      if (memoryTimerRef.current !== null) {
        window.clearTimeout(memoryTimerRef.current);
        memoryTimerRef.current = null;
      }
    };
  }, [mode]);

  // Ensure activeTab remains valid if user disables a module in Quick Settings.
  useEffect(() => {
    if (
      orderedEnabledTabs.length > 0 &&
      !orderedEnabledTabs.includes(activeTab)
    ) {
      setActiveTabState(orderedEnabledTabs[0]);
      setBentoNetworkView(null);
    }
  }, [activeTab, orderedEnabledTabs]);

  // Native Tauri IPC subscriptions + Keyboard Navigation (Esc + ArrowLeft/Right).
  useEffect(() => {
    let active = true;
    const unlisteners: Array<() => void> = [];

    void refreshMonitors();
    void getFrostState()
      .then((status) => {
        if (active && isNative) setFrostStatus(status);
      })
      .catch(() => {});

    const setup = async () => {
      const fns = await Promise.all([
        onNativeHover((state) => {
          if (active) handleHoverChange(state);
        }),
        onShortcut(() => {
          if (!active) return;
          if (modeRef.current !== "open") {
            openNotch({ takeFocus: false, viaShortcut: true });
          } else {
            closeNotch();
          }
        }),
        onNativeArrow((dir) => {
          if (!active) return;
          lastArrowAtRef.current = performance.now();
          stepTab(dir);
        }),
        onTrayOpen(() => {
          if (active) openNotch({ takeFocus: true });
        }),
        onNativeBlur(() => {
          if (
            active &&
            modeRef.current === "open" &&
            !pinnedRef.current &&
            !hoveringRef.current &&
            holdsCountRef.current === 0
          ) {
            closeNotch();
          }
        }),
        onNotchVisibilityChanged((visible) => {
          if (active) setIsFullscreenHidden(!visible);
        }),
        onDisplayConfigChanged((cfg) => {
          if (active) {
            updateSettings({
              hideFullscreen: cfg.hideFullscreen,
              hideMaximized: cfg.hideMaximized,
            });
          }
        }),
        onFrostChanged((status) => {
          if (active && isNative) setFrostStatus(status);
        }),
      ]);

      if (!active) {
        fns.forEach((fn) => fn());
        return;
      }
      unlisteners.push(...fns);
    };

    void setup();

    const onKeyDown = (e: KeyboardEvent) => {
      if (modeRef.current === "closed") return;

      if (e.key === "Escape") {
        e.preventDefault();
        if (specialPageRef.current) {
          setSpecialPage(null);
        } else {
          closeNotch();
        }
        return;
      }

      if (
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.metaKey
      ) {
        const target = e.target as HTMLElement | null;
        const isTyping =
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement ||
          Boolean(target?.isContentEditable);
        if (isTyping) return;

        e.preventDefault();
        if (performance.now() - lastArrowAtRef.current < 30) return;
        stepTab(e.key === "ArrowRight" ? 1 : -1);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      active = false;
      clearDwellTimer();
      clearLeaveTimer();
      clearShortcutCloseTimer();
      window.removeEventListener("keydown", onKeyDown);
      unlisteners.forEach((fn) => fn());
    };
  }, [
    clearDwellTimer,
    clearLeaveTimer,
    clearShortcutCloseTimer,
    closeNotch,
    handleHoverChange,
    openNotch,
    refreshMonitors,
    stepTab,
  ]);

  const lastHitKeyRef = useRef<string>("");
  const lastFrostRef = useRef<FrostRect | null>(null);
  const lastFrostKeyRef = useRef<string>("null");

  const sendRegions = useCallback(() => {
    const regions = lastRegionsRef.current;
    if (regions) {
      const frost = regions.hoverRect && regions.rect.w === 0 ? null : lastFrostRef.current;
      void setHitRect(regions, frost, window.innerWidth).catch((error) => {
        console.error("[tonznook] Could not sync hit regions", error);
      });
    }
  }, []);

  useEffect(() => () => {
    lastHitKeyRef.current = "";
    lastRegionsRef.current = {
      rect: { x: 0, y: 0, w: 0, h: 0 },
      buddy: null,
      dock: null,
      activityRects: [],
    };
    lastFrostRef.current = null;
    lastFrostKeyRef.current = "null";
    sendRegions();
  }, [sendRegions]);

  const syncFrostRect = useCallback((frost: FrostRect | null) => {
    const key = frost
      ? `${frost.x}|${frost.y}|${frost.w}|${frost.h}|${frost.r}|${frost.alpha}|${frost.floating ? 1 : 0}`
      : "null";
    if (key === lastFrostKeyRef.current) return;
    lastFrostKeyRef.current = key;
    lastFrostRef.current = frost;
    sendRegions();
  }, [sendRegions]);

  const syncHitRectForLayout = useCallback(
    (
      layout: NotchLayout,
      buddyRect?: HitRect | null,
      tuckedOverride?: boolean,
      dock: DockHit | null = null,
      activityRects: HitRect[] = [],
      mainRect?: HitRect,
    ) => {
      const rect = mainRect ?? computeTargetHitRect(layout, {
        mode,
        tucked: tuckedOverride ?? tucked,
        isFullscreenHidden,
        hasDockZone: dock !== null,
      });
      const regions: HitRegions = {
        rect,
        buddy: buddyRect && buddyRect.w > 0 && buddyRect.h > 0
          ? { rect: buddyRect, keepsHover: mode === "open" }
          : null,
        dock,
        activityRects,
        hoverRect: transitionHoverRect.current,
      };
      const key = JSON.stringify([regions, window.innerWidth]);
      if (key === lastHitKeyRef.current) return;
      lastHitKeyRef.current = key;
      lastRegionsRef.current = regions;
      sendRegions();
    },
    [mode, tucked, isFullscreenHidden, sendRegions],
  );

  const handleBrowserMouseEnter = useCallback(() => {
    if (!isNative) handleHoverChange("notch");
  }, [handleHoverChange]);

  const handleBrowserActivityEnter = useCallback(() => {
    if (!isNative) handleHoverChange("activity");
  }, [handleHoverChange]);

  const handleBrowserMouseLeave = useCallback(() => {
    if (!isNative && (peekTransitionRef.current === "idle" || peekTransitionRef.current === "in")) handleHoverChange("outside");
  }, [handleHoverChange]);

  return {
    settings,
    mode,
    peekTransition,
    reducedMotion,
    hovering,
    pinned,
    tucked,
    inputFocused,
    isFullscreenHidden,
    frostStatus,
    monitors,
    activeTab,
    bentoNetworkView,
    setBentoNetworkView,
    specialPage,
    activePage,
    settingsSection,
    openNotch,
    closeNotch,
    selectTab,
    stepTab,
    openSpecialPage,
    setSpecialPage,
    togglePinned,
    toggleTucked,
    setInputFocused,
    holdOpen,
    releaseHold,
    updateDisplayConfig,
    refreshMonitors,
    syncHitRectForLayout,
    syncFrostRect,
    syncPreventAutoOpen,
    handleBrowserMouseEnter,
    handleBrowserActivityEnter,
    handleBrowserMouseLeave,
  };
}
