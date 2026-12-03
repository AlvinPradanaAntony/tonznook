import { usePlayback } from "../features/music/Playback";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { syncFocusSound } from "../audio/focusSound";
import { buildLookTheme, frostInset, type LookKind } from "../design/looks";
import {
  DONE_DAY_STORAGE_KEY,
  demoActions,
  getBuddyRelaySnapshot,
  getPomoRemaining,
  getTimerLeft,
  setDemoRuntimeFlags,
  useDemoStore,
} from "../demo/demoStore";
import { NotchBuddy } from "../features/buddy/NotchBuddy";
import { PrayerSky } from "../features/modules/PrayerSky";
import {
  DropView,
  NotifsView,
  SnapView,
  SupportView,
} from "../features/modules/SpecialPages";
import { QuickSettingsView } from "../features/settings/QuickSettingsView";
import { BentoNotchLayout } from "../features/bento/BentoNotchLayout";
import {
  ClosedBar,
  computeClosedLayoutMetrics,
  getActiveNotifsForStack,
  getPersistentActivities,
  hasInteractiveClosedActivity,
} from "../notch/ClosedBar";
import { TAB_BY_ID, getEnabledTabs, isPageTall } from "../notch/tabs/registry";
import {
  catFreeCmd,
  isNative,
  keyboardFocus,
  onNativeDockMotion,
  onCatNeedSync,
  onCatRelay,
  watchDesktopCenter,
  type FrostRect,
  type HitRect,
  type DockZone,
} from "../platform/windowBridge";
import { updateSettings, type ModuleId, useSettings } from "../settings/store";
import { EyeOff, Pin, Settings } from "../ui/icons";
import { ActivityBubbles, useActivityRects, useActivitySession, type ActivityComposition } from "./ActivityBubbles";
import { DayConfetti, evaluateDoneDay } from "./DayConfetti";
import { NotchHeader } from "./NotchHeader";
import { NotchStatusBar } from "./NotchStatusBar";
import { HeaderPortalProvider } from "./headerContext";
import {
  DOCK_LAYOUT,
  WINDOW_BOUNDS,
  computeNotchLayout,
  type NotchLayoutStyle,
  type PositionMode,
} from "./geometry";
import { useNotchState, type ActivePageId } from "./useNotchState";
import { useWheelTabSwitch } from "./useWheelTabSwitch";

const DOCK_TUCK_DELAY_MS = 180;

export function NotchShell() {
  const settings = useSettings();
  const demo = useDemoStore();
  const activitySession = useActivitySession(demo.data);
  const [now, setNow] = useState(() => Date.now());
  const playback = usePlayback();
  const { track, peekUntil: playbackPeekUntil, lyricPositionMs, pausedAt } = playback;
  const closedDemo = useMemo(() => ({
    ...demo.data,
    media: { ...demo.data.media,
      active: playback.active && (!isNative || playback.playing || (pausedAt !== null && now < pausedAt + 30_000)),
      playing: playback.playing, position: playback.position },
  }), [demo.data, now, pausedAt, playback.active, playback.playing, playback.position]);
  const [rotIndex, setRotIndex] = useState(0);
  const [docHidden, setDocHidden] = useState(
    () => typeof document !== "undefined" && document.hidden,
  );
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [buddyRect, setBuddyRect] = useState<HitRect | null>(null);
  const [dockVisible, setDockVisible] = useState(false);
  const [dockFocused, setDockFocused] = useState(false);
  const [dockAnchorTop, setDockAnchorTop] = useState<number | null>(null);
  const [dockPinned, setDockPinned] = useState(false);
  const [bentoNetworkMonitorActive, setBentoNetworkMonitorActive] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isBumping, setIsBumping] = useState(false);
  const [confettiBurst, setConfettiBurst] = useState<{
    key: number;
    ox: number;
    oy: number;
    faceId?: string;
  } | null>(null);
  const confettiSequence = useRef(0);
  const lastFaceBurst = useRef<string | null>(null);

  // Dual-page slide state mirroring poni-frontend `slidePages()`
  const [slideState, setSlideState] = useState<{
    from: ActivePageId | null;
    to: ActivePageId;
    dir: 1 | -1;
  }>({
    from: null,
    to: settings.defaultTab,
    dir: 1,
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const notchRef = useRef<HTMLDivElement | null>(null);
  const activityRef = useRef<HTMLDivElement | null>(null);
  const earLeftRef = useRef<HTMLDivElement | null>(null);
  const dockHideTimerRef = useRef<number | null>(null);
  const dockPinnedRef = useRef(dockPinned);
  dockPinnedRef.current = dockPinned;
  const ctxMenuRef = useRef(ctxMenu);
  ctxMenuRef.current = ctxMenu;
  const prevOpenTodoDueRef = useRef<Map<string, number> | null>(null);
  const doneDayShownRef = useRef("");
  const pagesRef = useRef<HTMLDivElement | null>(null);
  const inPageRef = useRef<HTMLDivElement | null>(null);
  const outPageRef = useRef<HTMLDivElement | null>(null);
  const slideAnimsRef = useRef<Animation[]>([]);
  const prevPageRef = useRef<ActivePageId>(settings.defaultTab);

  // Track document visibility so animations/timers pause when minimized/occluded.
  useEffect(() => {
    const onVis = () => setDocHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const enabledTabs = useMemo(() => getEnabledTabs(settings), [settings]);
  const orderedTabIds = useMemo(
    () => enabledTabs.map((t) => t.id),
    [enabledTabs],
  );

  const notch = useNotchState({
    orderedEnabledTabs: orderedTabIds,
    onHoverEnter: () => demoActions.setBannerHover(true),
    onHoverLeave: () => demoActions.setBannerHover(false, 2000),
  });
  const [desktopCenter, setDesktopCenter] = useState<number | null>(null);
  useEffect(() => watchDesktopCenter(setDesktopCenter), []);

  const lastModeRef = useRef(notch.mode);
  const [settlingCompact, setSettlingCompact] = useState(false);
  const returningToCompact = notch.mode === "closed" &&
    (lastModeRef.current !== "closed" || settlingCompact);
  useLayoutEffect(() => {
    const previous = lastModeRef.current;
    lastModeRef.current = notch.mode;
    if (previous === "closed" || notch.mode !== "closed" || notch.reducedMotion ||
      notch.tucked || notch.isFullscreenHidden || docHidden) {
      setSettlingCompact(false);
      return;
    }
    const surface = notchRef.current;
    if (!surface) return;
    setSettlingCompact(true);
    let frame = 0;
    const check = () => {
      const moving = surface.getAnimations().some((animation) =>
        animation instanceof CSSTransition &&
        ["width", "height", "left", "top"].includes(animation.transitionProperty) &&
        animation.playState === "running");
      if (moving) frame = requestAnimationFrame(check);
      else setSettlingCompact(false);
    };
    frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [docHidden, notch.isFullscreenHidden, notch.mode, notch.reducedMotion, notch.tucked]);

  const shelfCount = orderedTabIds.includes("shelf") ? demo.data.shelf.length : 0;
  const hasActivities = shelfCount > 0 || activitySession !== null;

  useEffect(() => {
    if (notch.mode === "open" && demo.bannerHoverSince !== null) {
      demoActions.setBannerHover(false, 2000);
    }
  }, [demo.bannerHoverSince, notch.mode]);

  // Track closing transition class identically to Poni 1.7.0 (`closing`).
  const prevOpenRef = useRef(false);
  const isClosingSync = isClosing || (prevOpenRef.current && notch.mode !== "open");
  useLayoutEffect(() => {
    const isOpen = notch.mode === "open";
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = isOpen;

    let closeTimer = 0;

    if (wasOpen && !isOpen) {
      setIsClosing(true);
      closeTimer = window.setTimeout(() => setIsClosing(false), 500);
    } else if (!wasOpen && isOpen) {
      setIsClosing(false);
    }

    return () => {
      if (closeTimer) window.clearTimeout(closeTimer);
    };
  }, [notch.mode]);

  // Trigger haptic-like bump animation when transient HUD or track-change peek arrives while closed (poni-frontend `bump()`).
  const lastTransientKeyRef = useRef<string>("");
  const [suppressedPeek, setSuppressedPeek] = useState(0);
  useLayoutEffect(() => {
    if (isNative && notch.mode === "open") setSuppressedPeek(playbackPeekUntil);
  }, [notch.mode, playbackPeekUntil]);
  const peekUntil = isNative && (notch.mode === "open" || playbackPeekUntil === suppressedPeek)
    ? 0 : playbackPeekUntil;
  const lastPeekUntilRef = useRef<number>(peekUntil);
  useEffect(() => {
    const tr = demo.transient;
    const peekChanged =
      peekUntil > Date.now() && peekUntil !== lastPeekUntilRef.current;
    lastPeekUntilRef.current = peekUntil;

    const key = tr ? tr.kind : "";
    const transientChanged = Boolean(tr && key !== lastTransientKeyRef.current);
    lastTransientKeyRef.current = key;

    if (
      settings.haptics &&
      (transientChanged || peekChanged) &&
      notch.mode !== "open"
    ) {
      setIsBumping(false);
      const raf = window.requestAnimationFrame(() => setIsBumping(true));
      const timer = window.setTimeout(() => setIsBumping(false), 430);
      return () => {
        window.cancelAnimationFrame(raf);
        window.clearTimeout(timer);
      };
    }
  }, [peekUntil, demo.transient, notch.mode, settings.haptics]);

  // Horizontal slide transition (`slidePages`) between tabs when open.
  useLayoutEffect(() => {
    const from = prevPageRef.current;
    const to = notch.activePage;
    prevPageRef.current = to;

    const bothTabs =
      orderedTabIds.includes(from as ModuleId) &&
      orderedTabIds.includes(to as ModuleId);

    if (
      notch.reducedMotion ||
      !settings.fxTabSlide ||
      notch.mode !== "open" ||
      from === to ||
      !bothTabs
    ) {
      slideAnimsRef.current.forEach((a) => a.cancel());
      slideAnimsRef.current = [];
      setSlideState({ from: null, to, dir: 1 });
      return;
    }

    const fromIdx = orderedTabIds.indexOf(from as ModuleId);
    const toIdx = orderedTabIds.indexOf(to as ModuleId);
    const dir: 1 | -1 = toIdx < fromIdx ? -1 : 1;

    setSlideState({ from, to, dir });
  }, [notch.activePage, notch.mode, notch.reducedMotion, orderedTabIds, settings.fxTabSlide]);

  useLayoutEffect(() => {
    const inEl = inPageRef.current;
    const outEl = outPageRef.current;
    if (!slideState.from || !inEl || !outEl) {
      return;
    }

    slideAnimsRef.current.forEach((a) => a.cancel());

    const opts: KeyframeAnimationOptions = {
      duration: 320,
      easing: "cubic-bezier(0.2, 0.9, 0.3, 1)",
    };

    const inAnim = inEl.animate(
      [
        { opacity: 0, transform: `translateX(${slideState.dir * 60}%)` },
        { opacity: 1, transform: "none" },
      ],
      opts,
    );
    const outAnim = outEl.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: `translateX(${slideState.dir * -60}%)` },
      ],
      { ...opts, fill: "forwards" },
    );

    slideAnimsRef.current = [inAnim, outAnim];
    outAnim.onfinish = () => {
      slideAnimsRef.current = [];
      setSlideState((prev) =>
        prev.from === slideState.from && prev.to === slideState.to
          ? { ...prev, from: null }
          : prev,
      );
    };

    return () => {
      inAnim.cancel();
      outAnim.cancel();
    };
  }, [slideState.dir, slideState.from, slideState.to]);

  const activeBannerNotifs = useMemo(
    () =>
      notch.mode === "open"
        ? []
        : getActiveNotifsForStack(
            settings,
            demo.data,
            now,
            demo.bannerHoverSince,
          ),
    [demo.bannerHoverSince, demo.data, notch.mode, now, settings],
  );

  const effectiveTucked =
    (notch.tucked ||
      (settings.positionMode === "line" && activeBannerNotifs.length === 0)) &&
    notch.mode !== "open" &&
    demo.transient === null &&
    demo.claudeRequest === null &&
    !demo.data.teleprompter.stripOpen;

  const closedMetrics = useMemo(
    () =>
      computeClosedLayoutMetrics({
        settings,
        demo: closedDemo,
        track,
        lyricPositionMs,
        holdPausedLyric: pausedAt !== null && now < pausedAt + 3000,
        transient: demo.transient,
        claudeRequest: demo.claudeRequest,
        peekUntil,
        rotIndex,
        mode: notch.mode,
        tucked: effectiveTucked,
        hidden: notch.isFullscreenHidden || docHidden,
        now,
        bannerHoverSince: demo.bannerHoverSince,
      }),
    [
      demo.bannerHoverSince,
      demo.claudeRequest,
      closedDemo,
      track,
      lyricPositionMs,
      pausedAt,
      peekUntil,
      demo.transient,
      effectiveTucked,
      docHidden,
      notch.isFullscreenHidden,
      notch.mode,
      now,
      rotIndex,
      settings,
    ],
  );

  const preventAutoOpen = useMemo(
    () =>
      hasInteractiveClosedActivity({
        metrics: closedMetrics,
        claudeRequest: demo.claudeRequest,
        teleprompterStripOpen: demo.data.teleprompter.stripOpen,
        tucked: notch.tucked,
        now,
      }),
    [
      closedMetrics,
      demo.claudeRequest,
      demo.data.teleprompter.stripOpen,
      notch.tucked,
      now,
    ],
  );

  const { syncPreventAutoOpen } = notch;
  useEffect(() => {
    syncPreventAutoOpen(preventAutoOpen);
  }, [preventAutoOpen, syncPreventAutoOpen]);

  const baseLayout = useMemo(
    () =>
      computeNotchLayout({
        mode: notch.mode,
        tall: isPageTall(notch.activePage),
        tucked: effectiveTucked,
        isFullscreenHidden: notch.isFullscreenHidden,
        closedContentWidth: closedMetrics.closedContentWidth,
        closedRowHeight: closedMetrics.closedRowHeight,
        styledCompactClock: closedMetrics.styledClock,
        extraClosedHeight: closedMetrics.extraClosedHeight,
        teleprompterStrip: demo.data.teleprompter.stripOpen,
        settings,
      }),
    [
      closedMetrics.closedContentWidth,
      closedMetrics.closedRowHeight,
      closedMetrics.styledClock,
      closedMetrics.extraClosedHeight,
      demo.data.teleprompter.stripOpen,
      effectiveTucked,
      notch.activePage,
      notch.isFullscreenHidden,
      notch.mode,
      settings,
    ],
  );
  const compact = notch.mode !== "open" && !notch.tucked && !effectiveTucked &&
    !notch.isFullscreenHidden && !docHidden;
  const showCapsules = compact && !returningToCompact;
  const [composition, setComposition] = useState<ActivityComposition | null>(null);
  const updateComposition = useCallback((next: ActivityComposition) => {
    setComposition((current) => current &&
      current.width === next.width && current.offset === next.offset &&
      current.left === next.left && current.right === next.right ? current : next);
  }, []);
  const fallbackCenterOffset = hasActivities && desktopCenter !== null && compact
    ? desktopCenter - window.innerWidth / 2 : 0;
  const layout = useMemo(() => {
    if (showCapsules && hasActivities && composition && (composition.left || composition.right)) {
      return { ...baseLayout, w: composition.width, centerOffset: composition.offset };
    }
    const room = Math.max(0, ((stageRef.current?.clientWidth ?? WINDOW_BOUNDS.WIDTH) - baseLayout.w) / 2);
    const offset = Math.max(-room, Math.min(room, fallbackCenterOffset));
    return offset === 0 ? baseLayout : { ...baseLayout, centerOffset: offset };
  }, [baseLayout, composition, fallbackCenterOffset, hasActivities, showCapsules]);
  const compactMinimum = closedMetrics.styledClock || closedMetrics.inlineLyricsActive ||
    closedMetrics.extraClosedHeight > 0 || demo.data.teleprompter.stripOpen
    ? baseLayout.w
    : Math.min(baseLayout.w, Math.max(176, baseLayout.w - 48));
  const peekPreparing = notch.peekTransition === "prepare";

  const clearDockHideTimer = useCallback(() => {
    if (dockHideTimerRef.current !== null) {
      window.clearTimeout(dockHideTimerRef.current);
      dockHideTimerRef.current = null;
    }
  }, []);

  const isBentoLayout = settings.notchLayout === "bento";
  const hasDockZone = !isBentoLayout && notch.mode === "open";
  const isDockShown = hasDockZone && (dockVisible || dockPinned || dockFocused);
  const dockZoneTop = Math.round(layout.gap + layout.h);
  // Keep the previous area under a stationary pointer when a taller tab opens.
  const dockActiveTop = Math.min(dockAnchorTop ?? dockZoneTop, dockZoneTop);

  const handleDockMotion = useCallback((zone: DockZone) => {
    clearDockHideTimer();
    if (zone === "below") {
      setDockAnchorTop(dockZoneTop);
      setDockVisible(true);
      return;
    }
    setDockAnchorTop(null);
    if (dockPinnedRef.current) return;
    dockHideTimerRef.current = window.setTimeout(() => {
      dockHideTimerRef.current = null;
      if (!dockPinnedRef.current && !ctxMenuRef.current) {
        setDockVisible(false);
      }
    }, DOCK_TUCK_DELAY_MS);
  }, [clearDockHideTimer, dockZoneTop]);

  const dockMotionRef = useRef({ enabled: hasDockZone, handle: handleDockMotion });
  dockMotionRef.current = { enabled: hasDockZone, handle: handleDockMotion };
  const browserDockMotionRef = useRef({
    dockZoneTop,
    enter: notch.handleBrowserMouseEnter,
    leave: notch.handleBrowserMouseLeave,
  });
  browserDockMotionRef.current = {
    dockZoneTop,
    enter: notch.handleBrowserMouseEnter,
    leave: notch.handleBrowserMouseLeave,
  };

  useEffect(() => {
    if (!isNative) return;
    let active = true;
    const pending = onNativeDockMotion((zone) => {
      const { enabled, handle } = dockMotionRef.current;
      if (active && enabled) handle(zone);
    });
    return () => {
      active = false;
      void pending.then((unlisten) => unlisten());
    };
  }, []);

  useEffect(() => {
    if (isNative || !hasDockZone) return;
    let lastPosition: { x: number; y: number } | null = null;
    let lastZone: DockZone | null = null;
    const updateZone = (zone: DockZone) => {
      if (zone === lastZone) return;
      lastZone = zone;
      dockMotionRef.current.handle(zone);
      const { enter, leave } = browserDockMotionRef.current;
      if (zone === "outside") leave();
      else enter();
    };
    const onMouseMove = (event: MouseEvent) => {
      if (event.buttons || (lastPosition?.x === event.screenX && lastPosition.y === event.screenY)) return;
      lastPosition = { x: event.screenX, y: event.screenY };
      const stage = stageRef.current?.getBoundingClientRect();
      const body = notchRef.current?.getBoundingClientRect();
      if (!stage || !body) return;
      const { clientX: x, clientY: y } = event;
      const insideStage = x >= stage.left && x < stage.right && y >= stage.top && y < stage.bottom;
      const overBody = x >= body.left && x < body.right && y >= body.top && y < body.bottom;
      const relativeY = y - stage.top;
      const below =
        insideStage &&
        relativeY >= browserDockMotionRef.current.dockZoneTop &&
        relativeY <= DOCK_LAYOUT.HIT_BOTTOM;
      updateZone(below ? "below" : overBody ? "body" : "outside");
    };
    const onMouseLeave = () => {
      lastPosition = null;
      updateZone("outside");
    };
    window.addEventListener("mousemove", onMouseMove);
    document.documentElement.addEventListener("mouseleave", onMouseLeave);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      document.documentElement.removeEventListener("mouseleave", onMouseLeave);
    };
  }, [hasDockZone]);

  useWheelTabSwitch(stageRef, {
    isOpen: isDockShown,
    capture: true,
    acceptsWheel: (event) =>
      !event.ctrlKey &&
      event.clientY <= (stageRef.current?.getBoundingClientRect().top ?? 0) + DOCK_LAYOUT.HIT_BOTTOM &&
      notch.specialPage !== "drop" &&
      notch.specialPage !== "snap" &&
      (dockAnchorTop !== null ||
        (event.target instanceof Element &&
          !!event.target.closest("[data-dock-wheel-zone], #tonznook-dock"))),
    onStep: (direction) => {
      if (notch.specialPage !== null) {
        notch.selectTab(notch.activeTab);
      } else {
        const index = orderedTabIds.indexOf(notch.activeTab);
        const next = index >= 0 ? orderedTabIds[index + direction] : undefined;
        if (next) notch.selectTab(next);
      }
    },
  });

  const toggleDockPinned = useCallback(() => {
    if (!hasDockZone) return;
    clearDockHideTimer();
    const next = !dockPinned;
    setDockPinned(next);
    setDockVisible(next || dockAnchorTop !== null);
  }, [clearDockHideTimer, dockAnchorTop, dockPinned, hasDockZone]);

  useEffect(() => {
    if (!hasDockZone) {
      clearDockHideTimer();
      setDockVisible(false);
      setDockFocused(false);
      setDockAnchorTop(null);
      setDockPinned(false);
    }
    return clearDockHideTimer;
  }, [clearDockHideTimer, hasDockZone]);

  const { syncHitRectForLayout, syncFrostRect } = notch;
  const activityContentKey = showCapsules && hasActivities ? [
    shelfCount,
    activitySession?.kind,
    activitySession?.id,
    activitySession?.kind === "pomodoro" ? demo.data.pomo.phase : null,
    activitySession?.kind === "stopwatch" ? demo.data.stopwatch.running : null,
  ].join(":") : null;
  const syncActivityRects = useCallback((activityRects: HitRect[], main?: HitRect) => {
    syncHitRectForLayout(layout, buddyRect, effectiveTucked, hasDockZone ? {
      rect: {
        x: 0,
        y: Math.min(dockZoneTop, DOCK_LAYOUT.HIT_BOTTOM),
        w: WINDOW_BOUNDS.WIDTH,
        h: Math.max(0, DOCK_LAYOUT.HIT_BOTTOM - dockZoneTop),
      },
      activeTop: isDockShown ? dockActiveTop : null,
    } : null, activityRects, main);
  }, [buddyRect, dockActiveTop, dockZoneTop, effectiveTucked, hasDockZone, isDockShown, layout, notch.peekTransition, syncHitRectForLayout]);
  useActivityRects(stageRef, notchRef, activityRef, activityContentKey, baseLayout, compactMinimum,
    showCapsules, compact || notch.peekTransition === "in", !peekPreparing, desktopCenter,
    updateComposition, syncActivityRects);

  const layoutBoundsRef = useRef({ gap: layout.gap, h: layout.h });
  layoutBoundsRef.current = { gap: layout.gap, h: layout.h };
  const faceToast = closedMetrics.faceToast;
  const faceToastId = faceToast?.reaction.id;
  const faceToastUntil = faceToast?.until;
  const faceBurstOwner = settings.fxCelebrate ? faceToastId : undefined;
  const faceBurstOwnerRef = useRef(faceBurstOwner);
  useLayoutEffect(() => {
    faceBurstOwnerRef.current = faceBurstOwner;
    setConfettiBurst((current) =>
      current?.faceId && current.faceId !== faceBurstOwner ? null : current,
    );
  }, [faceBurstOwner]);

  useEffect(() => {
    if (faceToastUntil === undefined) return;
    const timeout = window.setTimeout(
      () => setNow(Date.now()),
      Math.max(0, faceToastUntil - Date.now()) + 1,
    );
    return () => window.clearTimeout(timeout);
  }, [faceToastUntil]);

  const handleFaceBurst = useCallback((id: string, hand: SVGRectElement) => {
    const stage = stageRef.current;
    if (!stage || faceBurstOwnerRef.current !== id || lastFaceBurst.current === id) return;
    const origin = hand.getBoundingClientRect();
    const stageBounds = stage.getBoundingClientRect();
    lastFaceBurst.current = id;
    setConfettiBurst({
      key: ++confettiSequence.current,
      ox: origin.left + origin.width / 2 - stageBounds.left,
      oy: origin.top + origin.height / 2 - stageBounds.top,
      faceId: id,
    });
  }, []);

  // Celebrate a done day (Poni `doneDayCheck`): confetti + buddy cheer once per day
  // when today's last active task is manually completed.
  useEffect(() => {
    if (demo.lastCheerAt === 0) {
      doneDayShownRef.current = "";
    }
    const res = evaluateDoneDay({
      items: demo.data.todo,
      prevOpenDue: prevOpenTodoDueRef.current,
      enabled: settings.fxCelebrate,
      hidden: notch.isFullscreenHidden || docHidden,
      memorySeenDay: doneDayShownRef.current,
    });
    prevOpenTodoDueRef.current = res.nextOpenDue;

    if (!res.shouldCelebrate) return;

    doneDayShownRef.current = res.dayKey;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(DONE_DAY_STORAGE_KEY, res.dayKey);
      } catch {
        // Ignore storage access errors.
      }
    }

    const reaction = faceToast?.reaction;
    const faceOwnsCelebration = reaction?.kind === "todo" &&
      reaction.todoId === res.completedItem?.id && reaction.doneAt === res.completedItem.doneAt;
    if (!faceOwnsCelebration) {
      const stageW = stageRef.current?.clientWidth || WINDOW_BOUNDS.WIDTH;
      const ox = stageW / 2;
      const { gap: curGap, h: curH } = layoutBoundsRef.current;
      const oy = Math.max(0, Math.min(curGap + curH - 6, WINDOW_BOUNDS.HEIGHT - 230));
      setConfettiBurst({ key: ++confettiSequence.current, ox, oy });
    }
    demoActions.triggerDoneDayCheer();
  }, [demo.data.todo, demo.lastCheerAt, docHidden, faceToast, notch.isFullscreenHidden, settings.fxCelebrate]);

  const handleConfettiComplete = useCallback((key: number) => {
    setConfettiBurst((cur) => (cur?.key === key ? null : cur));
  }, []);

  // Tick closed-bar clock/countdown only when visible and not resting.
  const persistentActs = useMemo(
    () => getPersistentActivities(settings, demo.data, now),
    [demo.data, now, settings],
  );

  const needsSecondTick =
    notch.mode !== "open" &&
    (persistentActs.some(
      (a) =>
        a.kind === "pomodoro" ||
        a.kind === "timer" ||
        a.kind === "stopwatch" ||
        a.kind === "prayer-soon",
    ) ||
      demo.transient !== null ||
      demo.timerBlinkUntil > now ||
      peekUntil > now ||
      (pausedAt !== null && now < pausedAt + 30_000) ||
      activeBannerNotifs.length > 0);

  useEffect(() => {
    setNow(Date.now());
  }, [
    notch.mode,
    pausedAt,
    peekUntil,
    demo.data.pomo.running,
    demo.data.timer.running,
    demo.data.stopwatch.running,
    demo.timerBlinkUntil,
  ]);

  useEffect(() => {
    if (notch.isFullscreenHidden || effectiveTucked || docHidden) return;
    const intervalMs = needsSecondTick ? 1000 : 15_000;
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [
    docHidden,
    effectiveTucked,
    needsSecondTick,
    notch.isFullscreenHidden,
  ]);

  useEffect(() => {
    const at = Date.now();
    const deadlines = pausedAt === null ? [peekUntil] : [peekUntil, pausedAt + 3000, pausedAt + 30_000];
    const next = Math.min(...deadlines.filter((deadline) => deadline > at));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), next - at + 1);
    return () => window.clearTimeout(timer);
  }, [now, pausedAt, peekUntil]);

  // Live-activity rotation every 6s when idle & multiple sources exist.
  useEffect(() => {
    if (
      notch.mode !== "closed" ||
      notch.hovering ||
      !settings.liveRotate ||
      persistentActs.length <= 1 ||
      notch.isFullscreenHidden ||
      effectiveTucked ||
      docHidden
    ) {
      return;
    }
    const id = window.setInterval(() => {
      setRotIndex((r) => (r + 1) % persistentActs.length);
    }, 6000);
    return () => window.clearInterval(id);
  }, [
    docHidden,
    effectiveTucked,
    notch.hovering,
    notch.isFullscreenHidden,
    notch.mode,
    persistentActs.length,
    settings.liveRotate,
  ]);

  // Sync runtime flags into demoStore so intervals sleep when hidden/resting.
  const statsActive =
    notch.mode === "open"
      ? notch.activePage === "stats" || notch.activePage === "dashboard" || bentoNetworkMonitorActive
      : settings.liveActivity &&
        (settings.liveSources.system ||
          settings.fpsCounter ||
          settings.idleLeft === "cpu" ||
          settings.idleLeft === "ram" ||
          settings.idleLeft === "net" ||
          settings.idleRight === "cpu" ||
          settings.idleRight === "ram" ||
          settings.idleRight === "net");

  useEffect(() => {
    setDemoRuntimeFlags({
      resting: notch.isFullscreenHidden || docHidden,
      statsActive,
    });
  }, [docHidden, notch.isFullscreenHidden, statsActive]);

  // Sync procedural Web Audio focus sound with Pomodoro state & settings.
  useEffect(() => {
    syncFocusSound(
      {
        focusSound: settings.focusSound,
        focusSoundVolume: settings.focusSoundVolume,
        focusSoundBreaks: settings.focusSoundBreaks,
      },
      {
        running: demo.data.pomo.running,
        phase: demo.data.pomo.phase,
      },
    );
  }, [
    demo.data.pomo.phase,
    demo.data.pomo.running,
    settings.focusSound,
    settings.focusSoundBreaks,
    settings.focusSoundVolume,
  ]);

  // Context menu hold & outside dismiss.
  const { holdOpen, releaseHold } = notch;
  useEffect(() => {
    if (!ctxMenu) return;
    holdOpen("ctx-menu");
    const close = () => setCtxMenu(null);
    window.addEventListener("pointerdown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      releaseHold("ctx-menu");
    };
  }, [ctxMenu, holdOpen, releaseHold]);

  const lookTheme = useMemo(
    () =>
      buildLookTheme({
        look: settings.notchLook,
        dockStyle: settings.dockStyle,
        notchColor: settings.notchColor,
        wallpaperColor: settings.wallpaperColor,
        frostAvailable: isNative ? notch.frostStatus.on : true,
        warmNight: settings.warmNight,
        warmNightStrength: settings.warmNightStrength,
        isOpen: notch.mode === "open",
        accentHex: track.accent,
        accent2Hex: track.accent2,
        colorGlow: settings.colorGlow,
      }),
    [
      notch.frostStatus.on,
      notch.mode,
      settings.colorGlow,
      settings.dockStyle,
      settings.notchColor,
      settings.notchLook,
      settings.wallpaperColor,
      settings.warmNight,
      settings.warmNightStrength,
      track.accent,
      track.accent2,
    ],
  );

  // Synchronize native Windows desktop blur backdrop with #notch live bounds (poni notchblur.rs).
  const isNativeBlurActive =
    isNative &&
    lookTheme.effectiveLook === "blur" &&
    notch.frostStatus.on &&
    !notch.isFullscreenHidden && !peekPreparing;

  useEffect(() => {
    if (!isNativeBlurActive) {
      syncFrostRect(null);
      return;
    }

    const el = notchRef.current;
    if (!el) return;

    let prevBox: { left: number; top: number; right: number; bottom: number } | null = null;
    let rafId = 0;
    let stillFrames = 0;
    let settleTimer = 0;

    const round1 = (n: number) => Math.round(n * 10) / 10;

    const measureFrost = (): FrostRect | null => {
      const b = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const p = prevBox ?? b;
      prevBox = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      const l = Math.max(b.left, 2 * b.left - p.left);
      const t = Math.max(b.top, 2 * b.top - p.top);
      const r = Math.min(b.right, 2 * b.right - p.right);
      const btm = Math.min(b.bottom, 2 * b.bottom - p.bottom);
      const w = Math.max(0, r - l);
      const h = Math.max(0, btm - t);
      const radius = parseFloat(cs.borderBottomLeftRadius) || 0;
      const alpha = Number(cs.opacity);
      return {
        x: round1(l),
        y: round1(t),
        w: round1(w),
        h: round1(h),
        r: round1(radius),
        alpha: Number.isFinite(alpha) ? round1(alpha) : 1,
        floating: layout.floating,
      };
    };

    const frostCheck = () => {
      if (rafId) return;
      prevBox = null;
      syncFrostRect(measureFrost());
    };

    let lastKey = "";
    const followFrost = () => {
      stillFrames = 0;
      if (rafId) return;
      const step = () => {
        rafId = 0;
        const rect = measureFrost();
        const key = rect ? JSON.stringify(rect) : "";
        if (key !== lastKey) {
          lastKey = key;
          stillFrames = 0;
          syncFrostRect(rect);
        } else {
          stillFrames += 1;
        }
        if (stillFrames < 8) {
          rafId = window.requestAnimationFrame(step);
        } else {
          window.clearTimeout(settleTimer);
          settleTimer = window.setTimeout(frostCheck, 220);
        }
      };
      rafId = window.requestAnimationFrame(step);
    };

    followFrost();

    const onStart = (e: Event) => {
      if (e.target === el) followFrost();
    };
    const onEnd = (e: Event) => {
      if (e.target === el) frostCheck();
    };

    el.addEventListener("transitionrun", onStart);
    el.addEventListener("animationstart", onStart);
    el.addEventListener("transitionend", onEnd);
    el.addEventListener("animationend", onEnd);
    const intervalId = window.setInterval(frostCheck, 1000);

    return () => {
      el.removeEventListener("transitionrun", onStart);
      el.removeEventListener("animationstart", onStart);
      el.removeEventListener("transitionend", onEnd);
      el.removeEventListener("animationend", onEnd);
      window.clearInterval(intervalId);
      window.clearTimeout(settleTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    effectiveTucked,
    isNativeBlurActive,
    layout.floating,
    layout.h,
    layout.r,
    layout.w,
    layout.centerOffset,
    notch.peekTransition,
    notch.frostStatus.shaped,
    notch.mode,
    settings.notchOpacity,
    syncFrostRect,
  ]);

  const closedOpacity =
    notch.mode === "closed" &&
    !notch.hovering &&
    !demo.transient &&
    !effectiveTucked &&
    !demo.data.teleprompter.stripOpen
      ? Math.max(0.2, Math.min(1, settings.notchOpacity / 100))
      : 1;

  const isBuddyResting = notch.isFullscreenHidden || docHidden;
  const isFreeNative =
    isNative && settings.catEnabled && settings.catSide === "free";

  const notchModeRef = useRef(notch.mode);
  notchModeRef.current = notch.mode;
  const openNotchRef = useRef(notch.openNotch);
  openNotchRef.current = notch.openNotch;

  useEffect(() => {
    if (!isNative) return;
    void catFreeCmd("sync", {
      enabled: settings.catEnabled,
      free: settings.catSide === "free",
      size: settings.catSize,
      hideWhenOpen: settings.catHideWhenOpen,
      open: notch.mode === "open",
    });
  }, [
    notch.mode,
    settings.catEnabled,
    settings.catHideWhenOpen,
    settings.catSide,
    settings.catSize,
  ]);

  useEffect(() => {
    if (!isFreeNative) return;
    void catFreeCmd("poni", {
      open: notch.mode === "open",
      snapshot: getBuddyRelaySnapshot(),
    });
  }, [
    demo.data.chats,
    playback.playing,
    demo.lastAnsweredAt,
    isFreeNative,
    notch.mode,
  ]);

  useEffect(() => {
    if (!isNative) return;
    let active = true;
    const unlisteners: Array<() => void> = [];

    const bind = async () => {
      const fns = await Promise.all([
        onCatNeedSync(() => {
          if (!active) return;
          void catFreeCmd("poni", {
            open: notchModeRef.current === "open",
            snapshot: getBuddyRelaySnapshot(),
          });
        }),
        onCatRelay((relay) => {
          if (!active) return;
          if (relay.kind === "send") {
            const text = (relay.payload as { text?: unknown } | null)?.text;
            if (typeof text === "string" && text.trim()) {
              demoActions.sendChatMessage(text);
            }
          } else if (relay.kind === "open") {
            openNotchRef.current({ tab: "chat", takeFocus: true });
          }
        }),
      ]);
      if (!active) {
        fns.forEach((fn) => fn());
        return;
      }
      unlisteners.push(...fns);
    };

    void bind();

    return () => {
      active = false;
      for (const fn of unlisteners) fn();
    };
  }, []);

  const isResting =
    notch.isFullscreenHidden ||
    effectiveTucked ||
    docHidden ||
    (notch.mode === "closed" &&
      !playback.playing &&
      !demo.transient &&
      !demo.claudeRequest &&
      !demo.data.chats.pending &&
      !demo.data.pomo.running &&
      !demo.data.timer.running &&
      !demo.data.stopwatch.running &&
      !demo.data.teleprompter.stripOpen &&
      demo.timerBlinkUntil <= now &&
      closedMetrics.stackedNotifs.length === 0);

  useEffect(() => {
    if (
      (notch.isFullscreenHidden || docHidden) &&
      demo.data.teleprompter.stripOpen &&
      demo.data.teleprompter.stripPlaying
    ) {
      demoActions.setTeleStripPlaying(false);
    }
  }, [
    demo.data.teleprompter.stripOpen,
    demo.data.teleprompter.stripPlaying,
    docHidden,
    notch.isFullscreenHidden,
  ]);

  const handleContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(WINDOW_BOUNDS.WIDTH - 172, Math.max(12, e.clientX));
    const y = Math.min(WINDOW_BOUNDS.HEIGHT - 260, Math.max(8, e.clientY));
    setCtxMenu({ x, y });
  };

  const renderPageNode = (pageId: ActivePageId) => {
    if (pageId === "settings") {
      return (
        <QuickSettingsView
          initialSection={notch.settingsSection}
          monitors={notch.monitors}
          onRefreshMonitors={() => void notch.refreshMonitors()}
          onUpdateDisplayConfig={notch.updateDisplayConfig}
          onOpenSpecial={(p) => notch.openSpecialPage(p)}
          onCloseSettings={() => notch.setSpecialPage(null)}
          onCloseNotch={notch.closeNotch}
          holdOpen={notch.holdOpen}
          releaseHold={notch.releaseHold}
        />
      );
    }
    if (pageId === "notifs") {
      return <NotifsView onBack={() => notch.setSpecialPage(null)} />;
    }
    if (pageId === "support") {
      return <SupportView onBack={() => notch.setSpecialPage(null)} />;
    }
    if (pageId === "drop") {
      return <DropView onBack={() => notch.setSpecialPage(null)} />;
    }
    if (pageId === "snap") {
      return <SnapView onBack={() => notch.setSpecialPage(null)} />;
    }

    const tabDef =
      TAB_BY_ID[pageId as ModuleId] ?? enabledTabs[0] ?? TAB_BY_ID.home;
    const TabComponent = tabDef.Component;
    return (
      <TabComponent
        onOpenTab={(tab) => notch.selectTab(tab)}
        onOpenSettings={(sec) => notch.openSpecialPage("settings", sec)}
        onCloseNotch={notch.closeNotch}
        holdOpen={notch.holdOpen}
        releaseHold={notch.releaseHold}
      />
    );
  };

  const hasMedia =
    playback.active && Boolean(track.title || track.artist);
  const onHome = isBentoLayout
    ? notch.specialPage === null
    : notch.activePage === "home";
  const teleOn = demo.data.teleprompter.stripOpen && notch.mode !== "open";

  const outlineSvgRef = useRef<SVGSVGElement | null>(null);
  const outlineGlowRef = useRef<SVGGElement | null>(null);
  const outlineTimerRef = useRef<SVGGElement | null>(null);
  const glowPathARef = useRef<SVGPathElement | null>(null);
  const glowPathBRef = useRef<SVGPathElement | null>(null);
  const timerPathARef = useRef<SVGPathElement | null>(null);
  const timerPathBRef = useRef<SVGPathElement | null>(null);
  const outlineGlowAnimsRef = useRef<Animation[]>([]);
  const outlineGlowOffTimerRef = useRef<number>(0);
  const activeGlowKeyRef = useRef("");
  const finishedFiniteGlowsRef = useRef<Set<string>>(new Set());
  const outlineRafRef = useRef(0);
  const outlineStillRef = useRef(0);
  const lastOutlineKeyRef = useRef("");
  const outlineTimerModeRef = useRef<"off" | "run" | "blink">("off");

  const prayerGlowName =
    closedMetrics.activeActivity?.kind === "prayer-soon"
      ? closedMetrics.activeActivity.name
      : "";
  const [prayerGlowExpired, setPrayerGlowExpired] = useState(false);

  useEffect(() => {
    setPrayerGlowExpired(false);
    if (!prayerGlowName) return;
    const id = window.setTimeout(() => setPrayerGlowExpired(true), 20_000);
    return () => window.clearTimeout(id);
  }, [prayerGlowName]);

  const outlineFx = useMemo(() => {
    if (
      notch.mode === "open" ||
      effectiveTucked ||
      notch.isFullscreenHidden
    ) {
      return null;
    }
    if (settings.fxGlow) {
      if (demo.transient) {
        const tr = demo.transient;
        const withinMaxGlow =
          tr.startedAt === undefined || now - tr.startedAt < 20_000;
        let col: string | null = null;
        let loops = Number.POSITIVE_INFINITY;
        if (withinMaxGlow) {
          if (tr.kind === "todo-alert") {
            col = "#ff9f2e";
          } else if (tr.kind === "battery-low") {
            col = "#ff453a";
          } else if (tr.kind === "charging") {
            col = "#30d158";
            loops = 2;
          } else if (
            tr.kind === "toast" &&
            tr.toastGlowColor &&
            (!tr.toastGlowDelayUntil || now >= tr.toastGlowDelayUntil)
          ) {
            col = tr.toastGlowColor;
          } else if (
            tr.kind === "toast" &&
            !tr.toastGlowDelayUntil &&
            tr.toastColor
          ) {
            col = tr.toastColor;
          }
        }
        if (col) {
          return {
            kind: "glow" as const,
            color: col,
            loops,
            key: `${tr.kind}|${col}|${tr.startedAt ?? 0}`,
            frac: 1,
            step: 0,
          };
        }
      }
      if (demo.data.chats.pending) {
        return {
          kind: "glow" as const,
          color: "#0a84ff",
          loops: Number.POSITIVE_INFINITY,
          key: "ai",
          frac: 1,
          step: 0,
        };
      }
      if (prayerGlowName && !prayerGlowExpired) {
        return {
          kind: "glow" as const,
          color: "#ff9f2e",
          loops: Number.POSITIVE_INFINITY,
          key: `prayer|${prayerGlowName}`,
          frac: 1,
          step: 0,
        };
      }
    }
    if (
      settings.fxTimerLine &&
      settings.liveActivity &&
      (settings.liveSources.pomodoro || settings.liveSources.timer)
    ) {
      if (demo.timerBlinkUntil > now) {
        return {
          kind: "blink" as const,
          color: "#ff453a",
          loops: 4,
          key: `blink|${demo.timerBlinkUntil}`,
          frac: 1,
          step: 0,
        };
      }
      const runs: Array<[number, number, string]> = [];
      if (
        settings.liveSources.timer &&
        demo.data.timer.active &&
        demo.data.timer.running &&
        demo.data.timer.total > 0
      ) {
        runs.push([
          getTimerLeft(demo.data.timer, now),
          demo.data.timer.total,
          "timer",
        ]);
      }
      if (
        settings.liveSources.pomodoro &&
        demo.data.pomo.running &&
        demo.data.pomo.total > 0
      ) {
        runs.push([
          getPomoRemaining(demo.data.pomo, now),
          demo.data.pomo.total,
          "pomo",
        ]);
      }
      if (runs.length > 0) {
        runs.sort((a, b) => a[0] - b[0]);
        const [left, total, key] = runs[0];
        const frac = Math.max(0, Math.min(1, left / total));
        const color =
          frac > 0.5 ? "#30d158" : frac > 0.25 ? "#ff9f0a" : "#ff453a";
        return {
          kind: "timer" as const,
          color,
          loops: 0,
          key,
          frac,
          step: 1000 / total,
        };
      }
    }
    return null;
  }, [
    demo.data.chats.pending,
    demo.data.pomo,
    demo.data.timer,
    demo.timerBlinkUntil,
    demo.transient,
    effectiveTucked,
    notch.isFullscreenHidden,
    notch.mode,
    now,
    prayerGlowExpired,
    prayerGlowName,
    settings.fxGlow,
    settings.fxTimerLine,
    settings.liveActivity,
    settings.liveSources.pomodoro,
    settings.liveSources.timer,
  ]);

  const outlineGlowKey = outlineFx?.kind === "glow" ? outlineFx.key : "";
  const outlineGlowLoops = outlineFx?.kind === "glow" ? outlineFx.loops : 0;

  useEffect(() => {
    window.clearTimeout(outlineGlowOffTimerRef.current);
    outlineGlowOffTimerRef.current = 0;
    const g = outlineGlowRef.current;

    if (!outlineGlowKey || !g) {
      activeGlowKeyRef.current = "";
      outlineGlowOffTimerRef.current = window.setTimeout(() => {
        outlineGlowOffTimerRef.current = 0;
        outlineGlowAnimsRef.current.forEach((a) => a.cancel());
        outlineGlowAnimsRef.current = [];
      }, 350);
      return;
    }

    if (
      Number.isFinite(outlineGlowLoops) &&
      finishedFiniteGlowsRef.current.has(outlineGlowKey)
    ) {
      return;
    }

    if (
      activeGlowKeyRef.current === outlineGlowKey &&
      outlineGlowAnimsRef.current.length > 0
    ) {
      return;
    }

    outlineGlowAnimsRef.current.forEach((a) => a.cancel());
    outlineGlowAnimsRef.current = [];
    activeGlowKeyRef.current = outlineGlowKey;

    const ease = "cubic-bezier(0.45, 0.05, 0.3, 1)";
    const frames: Keyframe[] = [
      { offset: 0, strokeDasharray: "0 200", strokeDashoffset: "0", opacity: 0, easing: ease },
      { offset: 0.08, opacity: 1, easing: ease },
      { offset: 0.45, strokeDasharray: "100 200", strokeDashoffset: "0", easing: ease },
      { offset: 0.8, strokeDasharray: "100 200", strokeDashoffset: "-100", opacity: 1, easing: ease },
      { offset: 1, strokeDasharray: "100 200", strokeDashoffset: "-100", opacity: 0 },
    ];
    const paths = Array.from(g.querySelectorAll("path"));
    const anims = paths.map((p) =>
      p.animate(frames, {
        duration: outlineGlowLoops === 2 ? 1400 : 1800,
        iterations: outlineGlowLoops,
      }),
    );
    if (Number.isFinite(outlineGlowLoops) && anims[0]) {
      const doneKey = outlineGlowKey;
      anims[0].onfinish = () => {
        if (finishedFiniteGlowsRef.current.size > 24) {
          finishedFiniteGlowsRef.current.clear();
        }
        finishedFiniteGlowsRef.current.add(doneKey);
      };
    }
    outlineGlowAnimsRef.current = anims;
  }, [outlineGlowKey, outlineGlowLoops]);

  useEffect(() => {
    return () => {
      window.clearTimeout(outlineGlowOffTimerRef.current);
      outlineGlowOffTimerRef.current = 0;
      outlineGlowAnimsRef.current.forEach((a) => a.cancel());
      outlineGlowAnimsRef.current = [];
    };
  }, []);

  const showOutlineSvg = settings.fxGlow || settings.fxTimerLine;

  const drawOutlineFromDom = useCallback(() => {
    const svg = outlineSvgRef.current;
    const notchEl = notchRef.current;
    const earEl = earLeftRef.current;
    const ga = glowPathARef.current;
    const gb = glowPathBRef.current;
    const ta = timerPathARef.current;
    const tb = timerPathBRef.current;
    if (!svg || !notchEl || !ga || !gb || !ta || !tb) return false;

    const cs = getComputedStyle(notchEl);
    const w = parseFloat(cs.width) || 0;
    const h = parseFloat(cs.height) || 0;
    const floating = notchEl.classList.contains("floating");
    const ecs = earEl ? getComputedStyle(earEl) : null;
    const ear = floating || !ecs ? 0 : parseFloat(ecs.width) || 0;
    const earH = floating || !ecs ? 0 : parseFloat(ecs.height) || 0;
    const r = Math.max(
      0,
      Math.min(
        parseFloat(cs.borderBottomLeftRadius) || 0,
        w / 2,
        floating ? h / 2 : h,
      ),
    );
    const key = `${w}|${h}|${r}|${ear}|${earH}|${floating ? 1 : 0}`;
    if (key === lastOutlineKeyRef.current) return false;
    lastOutlineKeyRef.current = key;

    const n = (v: number) => Math.round(v * 10) / 10;
    const half = (left: boolean) => {
      const x = (d: number) => n(left ? d : w - d);
      const sw = left ? 1 : 0;
      const base = `M${n(w / 2)},${n(h)} L${x(r)},${n(h)} A${n(r)} ${n(r)} 0 0 ${sw} ${x(0)},${n(h - r)}`;
      if (floating) {
        return `${base} L${x(0)},${n(r)} A${n(r)} ${n(r)} 0 0 ${sw} ${x(r)},0 L${n(w / 2)},0`;
      }
      const ey = Math.max(0, Math.min(earH, h - r));
      const ex = earH ? (ear * ey) / earH : 0;
      const up = `${base} L${x(0)},${n(ey)}`;
      return ey ? `${up} A${n(ex)} ${n(ey)} 0 0 ${1 - sw} ${x(-ex)},0` : up;
    };

    const a = half(true);
    const b = half(false);
    const pad = 12;
    const left = n(-ear - pad);
    const top = -pad;
    const bw = n(w + (ear + pad) * 2);
    const bh = n(h + pad * 2);

    svg.setAttribute("viewBox", `${left} ${top} ${bw} ${bh}`);
    svg.style.left = `${left}px`;
    svg.style.top = `${top}px`;
    svg.style.width = `${bw}px`;
    svg.style.height = `${bh}px`;

    ga.setAttribute("d", a);
    gb.setAttribute("d", b);
    ta.setAttribute("d", a);
    tb.setAttribute("d", b);
    return true;
  }, []);

  const followOutline = useCallback(() => {
    outlineStillRef.current = 0;
    if (outlineRafRef.current) return;
    const step = () => {
      outlineRafRef.current = 0;
      if (drawOutlineFromDom()) {
        outlineStillRef.current = 0;
      } else {
        outlineStillRef.current += 1;
      }
      if (outlineStillRef.current < 6) {
        outlineRafRef.current = window.requestAnimationFrame(step);
      }
    };
    outlineRafRef.current = window.requestAnimationFrame(step);
  }, [drawOutlineFromDom]);

  useEffect(() => {
    if (!showOutlineSvg) {
      lastOutlineKeyRef.current = "";
      if (outlineRafRef.current) {
        window.cancelAnimationFrame(outlineRafRef.current);
        outlineRafRef.current = 0;
      }
      return;
    }
    const notchEl = notchRef.current;
    if (!notchEl) return;

    const onTransitionRun = (e: TransitionEvent) => {
      if (
        e.target === notchEl ||
        (e.target instanceof HTMLElement && e.target.classList.contains("ear"))
      ) {
        followOutline();
      }
    };
    const onTransitionEnd = (e: TransitionEvent) => {
      if (
        e.target === notchEl ||
        (e.target instanceof HTMLElement && e.target.classList.contains("ear"))
      ) {
        drawOutlineFromDom();
      }
    };

    notchEl.addEventListener("transitionrun", onTransitionRun);
    notchEl.addEventListener("transitionend", onTransitionEnd);
    return () => {
      notchEl.removeEventListener("transitionrun", onTransitionRun);
      notchEl.removeEventListener("transitionend", onTransitionEnd);
      if (outlineRafRef.current) {
        window.cancelAnimationFrame(outlineRafRef.current);
        outlineRafRef.current = 0;
      }
    };
  }, [drawOutlineFromDom, followOutline, showOutlineSvg]);

  useLayoutEffect(() => {
    if (!showOutlineSvg) return;
    drawOutlineFromDom();
    followOutline();
  }, [
    drawOutlineFromDom,
    followOutline,
    layout.ear,
    layout.earY,
    layout.floating,
    layout.h,
    layout.r,
    layout.w,
    notch.mode,
    showOutlineSvg,
  ]);

  useLayoutEffect(() => {
    const gGlow = outlineGlowRef.current;
    const gTimer = outlineTimerRef.current;
    const ta = timerPathARef.current;
    const tb = timerPathBRef.current;
    if (!outlineFx) {
      outlineTimerModeRef.current = "off";
      return;
    }
    if (outlineFx.kind === "glow") {
      outlineTimerModeRef.current = "off";
      gGlow?.style.setProperty("--ol-c", outlineFx.color);
      return;
    }
    gTimer?.style.setProperty("--ol-c", outlineFx.color);
    if (!ta || !tb) return;

    if (outlineFx.kind === "blink") {
      outlineTimerModeRef.current = "blink";
      ta.style.strokeDasharray = "";
      tb.style.strokeDasharray = "";
      return;
    }

    const snap = outlineTimerModeRef.current !== "run" || outlineFx.step < 0.005;
    outlineTimerModeRef.current = "run";
    const dash = `${(outlineFx.frac * 100).toFixed(2)} 200`;
    for (const p of [ta, tb]) {
      p.style.transition = snap ? "none" : "";
      p.style.strokeDasharray = dash;
      if (snap) {
        p.getBoundingClientRect();
        p.style.transition = "";
      }
    }
  }, [outlineFx]);

  const unshapedBlur =
    isNative &&
    lookTheme.effectiveLook === "blur" &&
    notch.frostStatus.on &&
    !notch.frostStatus.shaped;
  const effectiveRadius = unshapedBlur ? Math.min(layout.r, 16) : layout.r;
  const frostD = unshapedBlur ? frostInset(effectiveRadius) : 0;

  const notchClasses = [
    notch.mode === "open" ? "open" : "closed",
    isBentoLayout ? "layout-bento" : "",
    isClosingSync ? "closing" : "",
    isBumping ? "bump" : "",
    notch.hovering ? "hovering" : "",
    notch.mode === "peek" ? "peeking" : "",
    layout.floating ? "floating" : "",
    layout.curveOwn ? "curve-own" : "",
    effectiveTucked || notch.isFullscreenHidden ? "autohidden" : "",
    effectiveTucked ? "tucked" : "",
    closedMetrics.lyricsTwo ? "lyrics-two" : "",
    teleOn ? "tele-on" : "",
    `look-${lookTheme.effectiveLook}`,
    !isNative && lookTheme.effectiveLook === "blur" ? "css-blur" : "",
    lookTheme.inkDark ? "ink-dark" : "",
    settings.colorGlow ? "glow-on" : "",
    hasMedia ? "has-media" : "",
    onHome ? "on-home" : "",
    settings.notchShadow === "off" ? "shadow-off" : "",
    settings.notchShadow === "opening" ? "shadow-opening" : "",
    settings.clockBold ? "clock-bold" : "",
    demo.transient ? "alerting" : "",
    isResting ? "notch-resting" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const notchStyle: CSSProperties = {
    ...(lookTheme.cssVars as CSSProperties),
    "--w": `${layout.w}px`,
    "--notch-center-offset": `${layout.centerOffset ?? 0}px`,
    "--h": `${layout.h}px`,
    "--closed-h": `${layout.closedH}px`,
    "--r": `${effectiveRadius}px`,
    "--activity-radius": `${layout.floating ? effectiveRadius : Math.round(layout.closedH / 2)}px`,
    "--frost-d": `${frostD}px`,
    "--ear": `${layout.ear}px`,
    "--ear-y": `${layout.earY}px`,
    "--gap": `${layout.gap}px`,
    "--open-w": `${layout.openW}px`,
    "--dock-gap": `${DOCK_LAYOUT.GAP}px`,
    "--dock-h": `${DOCK_LAYOUT.HEIGHT}px`,
    "--closed-opacity": String(closedOpacity),
  } as CSSProperties;

  const dockThemeClasses = [
    isDockShown ? "open" : "",
    isClosingSync ? "closing" : "",
    `look-${lookTheme.effectiveLook}`,
    !isNative && lookTheme.effectiveLook === "blur" ? "css-blur" : "",
    lookTheme.inkDark ? "ink-dark" : "",
    settings.colorGlow ? "glow-on" : "",
    hasMedia ? "has-media" : "",
    onHome ? "on-home" : "",
    settings.notchShadow === "off" ? "shadow-off" : "",
    settings.notchShadow === "opening" ? "shadow-opening" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const showOpenBody = notch.mode === "open" || isClosingSync;
  const isSliding = slideState.from !== null;
  const activeTabIdx = orderedTabIds.indexOf(notch.activeTab);
  const canPrevTab =
    notch.specialPage !== null ? true : activeTabIdx > 0;
  const canNextTab =
    notch.specialPage !== null
      ? false
      : activeTabIdx >= 0 && activeTabIdx < orderedTabIds.length - 1;
  const handlePrevTab = () => {
    if (notch.specialPage !== null) {
      notch.setSpecialPage(null);
    } else {
      notch.stepTab(-1);
    }
  };
  const handleNextTab = () => {
    if (notch.specialPage === null) {
      notch.stepTab(1);
    }
  };

  return (
    <div
      className={`relative size-full overflow-hidden pointer-events-none ${
        !isNative
          ? "bg-[radial-gradient(ellipse_at_top,#1f2a44_0%,#0d111a_55%,#07090e_100%)]"
          : "bg-transparent"
      }`}
    >
      {/* Centered notch window */}
      <div
        ref={stageRef}
        className="relative mx-auto h-full pointer-events-none"
        data-peek-transition={notch.peekTransition}
        style={{ width: WINDOW_BOUNDS.WIDTH, maxWidth: "100%", ...notchStyle }}
      >
        <HeaderPortalProvider activeScope={notch.activePage}>
          {isDockShown && (
            <div
              aria-hidden="true"
              data-dock-wheel-zone
              className="absolute inset-x-0 pointer-events-auto"
              style={{ top: dockActiveTop, height: Math.max(0, DOCK_LAYOUT.HIT_BOTTOM - dockActiveTop) }}
              onContextMenu={handleContextMenu}
            />
          )}
          {/* Pure CSS Notch Shell + Radial-Gradient Concave Ears */}
          <div
            ref={notchRef}
            id="notch"
            className={`${notchClasses} ${peekPreparing ? "pointer-events-none" : "pointer-events-auto"} select-none`}
            inert={peekPreparing}
            onMouseEnter={hasDockZone ? undefined : notch.handleBrowserMouseEnter}
            onMouseLeave={hasDockZone ? undefined : notch.handleBrowserMouseLeave}
            onClick={(e) => {
              const target = e.target as HTMLElement | null;
              if (
                target?.closest(
                  "button, input, textarea, select, a, .mini-ctl, .notif-stack, .nf-card, .claude-stack, .tele-strip, .todo-acts",
                )
              ) {
                return;
              }
              if (notch.tucked && settings.positionMode !== "line") {
                notch.toggleTucked();
              } else if (notch.mode !== "open") {
                const act = closedMetrics.activeActivity;
                const actKind = act?.kind;
                if (
                  act?.kind === "transient" &&
                  act.transient.kind === "toast" &&
                  act.transient.toastTab
                ) {
                  const tab = act.transient.toastTab;
                  demoActions.clearTransient();
                  if (orderedTabIds.includes(tab)) {
                    notch.openNotch({ tab });
                    return;
                  }
                }
                if (actKind === "pomodoro") {
                  demoActions.setPomoSubView("pomodoro");
                } else if (actKind === "timer") {
                  demoActions.setPomoSubView("timer");
                } else if (actKind === "stopwatch") {
                  demoActions.setPomoSubView("stopwatch");
                }
                const targetTab: ModuleId | undefined =
                  actKind === "pomodoro" ||
                  actKind === "timer" ||
                  actKind === "stopwatch"
                    ? "pomodoro"
                    : actKind === "todo-due" ||
                        (act?.kind === "transient" &&
                          act.transient.kind === "todo-alert")
                      ? "todo"
                      : actKind === "prayer-soon"
                        ? "prayer"
                        : actKind === "event-soon"
                          ? "calendar"
                          : undefined;
                if (targetTab && orderedTabIds.includes(targetTab)) {
                  notch.openNotch({ tab: targetTab });
                } else {
                  notch.openNotch();
                }
              }
            }}
            onContextMenu={handleContextMenu}
            onFocusCapture={(e) => {
              const tag = (e.target as HTMLElement | null)?.tagName;
              if (
                tag === "INPUT" ||
                tag === "TEXTAREA" ||
                tag === "SELECT"
              ) {
                notch.setInputFocused(true);
                void keyboardFocus(true);
              }
            }}
            onBlurCapture={(e) => {
              if (
                !e.currentTarget.contains(e.relatedTarget as Node | null)
              ) {
                notch.setInputFocused(false);
              }
            }}
          >
            <div ref={earLeftRef} className="ear left" />
            <div className="ear right" />

            <div className="notch-clip">
              <div id="glow" />
              {notch.mode === "open" &&
                settings.prayerBackground !== "off" &&
                (notch.activePage === "prayer" || isBentoLayout) && (
                  <PrayerSky now={now} mode={settings.prayerBackground} />
                )}

              {/* Collapsed / Peek Bar */}
              <div id="closed-layer">
                <ClosedBar
                  settings={settings}
                  demo={closedDemo}
                  metrics={closedMetrics}
                  claudeRequest={demo.claudeRequest}
                  mode={notch.mode}
                  hovering={notch.hovering}
                  tucked={effectiveTucked}
                  resting={isResting}
                  accentHex={lookTheme.accentHex}
                  now={now}
                  peekUntil={peekUntil}
                  onOpenNotifs={() => notch.openSpecialPage("notifs")}
                  onFaceBurst={handleFaceBurst}
                />
              </div>

              {/* Top Status Strip (DAY, Time · Arrows · Title · Battery) + Modular Pages, OR Bento Rail Layout */}
              <div id="open-layer" aria-hidden={notch.mode !== "open"}>
                {isBentoLayout ? (
                  showOpenBody && (
                    <BentoNotchLayout
                      isOpen={notch.mode === "open"}
                      activeTab={notch.activeTab}
                      networkView={notch.bentoNetworkView}
                      specialPage={notch.specialPage}
                      activePage={notch.activePage}
                      settingsSection={notch.settingsSection}
                      settings={settings}
                      pinned={notch.pinned}
                      monitors={notch.monitors}
                      onRefreshMonitors={() => void notch.refreshMonitors()}
                      onUpdateDisplayConfig={notch.updateDisplayConfig}
                      onSelectTab={(tab) => notch.selectTab(tab)}
                      onSelectNetworkView={notch.setBentoNetworkView}
                      onOpenSpecial={(p, sec) => notch.openSpecialPage(p, sec)}
                      onClearSpecial={() => notch.setSpecialPage(null)}
                      onCloseNotch={notch.closeNotch}
                      onTogglePinned={notch.togglePinned}
                      onNetworkMonitorActiveChange={setBentoNetworkMonitorActive}
                      holdOpen={notch.holdOpen}
                      releaseHold={notch.releaseHold}
                    />
                  )
                ) : (
                  <>
                    <NotchStatusBar
                      isOpen={notch.mode === "open"}
                      activePage={notch.activePage}
                      dockPinned={dockPinned}
                      settings={settings}
                      demo={demo.data}
                      transient={demo.transient}
                      canPrevTab={canPrevTab}
                      canNextTab={canNextTab}
                      onPrevTab={handlePrevTab}
                      onNextTab={handleNextTab}
                      onToggleDockPin={toggleDockPinned}
                    />

                    {showOpenBody && (
                      <div
                        id="pages"
                        ref={pagesRef}
                        className={`relative flex-1 min-h-0 ${isSliding ? "sliding" : ""}`}
                      >
                        {slideState.from && (
                          <div
                            ref={outPageRef}
                            key={`out-${slideState.from}`}
                            className="absolute inset-0 pointer-events-none"
                          >
                            {renderPageNode(slideState.from)}
                          </div>
                        )}

                        <div
                          ref={inPageRef}
                          key={`in-${notch.activePage}`}
                          className={`absolute inset-0 ${
                            !isSliding && (notch.specialPage || !settings.fxTabSlide)
                              ? "tab-page-in"
                              : ""
                          }`}
                        >
                          {renderPageNode(notch.activePage)}
                        </div>
                      </div>
                    )}

                    {/* Bottom tucked dock handle */}
                    {notch.mode === "open" && (
                      <div
                        aria-hidden="true"
                        className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[200px] h-[14px] flex items-end justify-center pb-[4px] pointer-events-none z-10"
                      >
                        <span
                          className={`tonznook-dock-handle ${
                            isDockShown ? "dock-shown" : ""
                          }`}
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {showOutlineSvg && (
              <svg ref={outlineSvgRef} id="outlineFx" aria-hidden="true">
                <g
                  ref={outlineGlowRef}
                  className={`ol-glow ${outlineFx?.kind === "glow" ? "on" : ""}`}
                >
                  <path ref={glowPathARef} pathLength={100} />
                  <path ref={glowPathBRef} pathLength={100} />
                </g>
                <g
                  ref={outlineTimerRef}
                  className={`ol-timer ${
                    outlineFx?.kind === "timer" || outlineFx?.kind === "blink"
                      ? "on"
                      : ""
                  } ${outlineFx?.kind === "blink" ? "blink" : ""}`}
                >
                  <path ref={timerPathARef} pathLength={100} />
                  <path ref={timerPathBRef} pathLength={100} />
                </g>
              </svg>
            )}
          </div>

          {/* Tonznook Split Floating Header Dock (2 Capsules below Notch) */}
          {!isBentoLayout && (
            <NotchHeader
              tabs={enabledTabs}
              activePage={notch.activePage}
              isOpen={notch.mode === "open"}
              dockVisible={isDockShown}
              onDockFocusChange={setDockFocused}
              reducedMotion={notch.reducedMotion}
              settings={settings}
              demo={demo.data}
              pinned={notch.pinned}
              className={dockThemeClasses}
              onSelectTab={(tab) => notch.selectTab(tab)}
              onOpenSpecial={(p) => notch.openSpecialPage(p)}
              onTogglePinned={notch.togglePinned}
              onToggleTucked={notch.toggleTucked}
              onContextMenu={handleContextMenu}
            />
          )}
        </HeaderPortalProvider>

        {showCapsules && (
          <ActivityBubbles
            activityRef={activityRef}
            data={demo.data}
            owner={activitySession}
            shelfCount={shelfCount}
            themeClass={`look-${lookTheme.effectiveLook}`}
            interactive={!peekPreparing}
            reducedMotion={notch.reducedMotion}
            onOpenShelf={() => notch.openNotch({ tab: "shelf" })}
            onHoverEnter={notch.handleBrowserActivityEnter}
            onHoverLeave={notch.handleBrowserMouseLeave}
          />
        )}

        {/* Three.js / Custom Skin 3D Buddy as direct sibling for CSS lockstep transitions */}
        <NotchBuddy
          layout={layout}
          settings={settings}
          mode={notch.mode}
          dockVisible={isDockShown}
          tucked={effectiveTucked}
          isFullscreenHidden={notch.isFullscreenHidden}
          resting={isBuddyResting}
          free={!isNative && settings.catSide === "free"}
          suppressHidden={isNative && settings.catSide === "free"}
          onOpenChat={() => notch.openNotch({ tab: "chat", takeFocus: true })}
          holdOpen={notch.holdOpen}
          releaseHold={notch.releaseHold}
          onBuddyRectChange={setBuddyRect}
          onOpenHoverChange={(hovering) => {
            if (hasDockZone) return;
            if (hovering) {
              notch.handleBrowserMouseEnter();
            } else {
              notch.handleBrowserMouseLeave();
            }
          }}
        />

        {confettiBurst && (!confettiBurst.faceId || confettiBurst.faceId === faceBurstOwner) && (
          <DayConfetti
            key={confettiBurst.key}
            burstKey={confettiBurst.key}
            originX={confettiBurst.ox}
            originY={confettiBurst.oy}
            compact={Boolean(confettiBurst.faceId)}
            onComplete={handleConfettiComplete}
          />
        )}

        {/* Context Menu */}
        {ctxMenu && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`pointer-events-auto absolute z-50 w-[166px] rounded-notch-panel border p-1 flex flex-col gap-0.5 text-notch-sm ${
              lookTheme.inkDark
                ? "bg-[#f5f5f7]/95 text-[#1d1d1f] border-black/10 shadow-[0_10px_28px_rgba(0,0,0,0.22)]"
                : "bg-[#242428]/95 text-[#f5f5f7] border-white/12 shadow-notch-popover"
            }`}
            style={{ left: ctxMenu.x, top: ctxMenu.y }}
          >
            <div className="px-2 py-0.5 text-notch-2xs font-bold uppercase tracking-wider text-zinc-400">
              Layout
            </div>
            <div className="grid grid-cols-2 gap-1 px-1 pb-0.5">
              {(
                [
                  ["classic", "Classic"],
                  ["bento", "Bento Rail"],
                ] as ReadonlyArray<[NotchLayoutStyle, string]>
              ).map(([ly, lbl]) => (
                <button
                  key={ly}
                  type="button"
                  onClick={() => {
                    updateSettings({ notchLayout: ly });
                    setCtxMenu(null);
                  }}
                  className={`px-1.5 py-1 rounded-notch-control text-notch-caption hover:bg-notch-blue hover:text-white ${
                    settings.notchLayout === ly
                      ? "bg-white/15 font-semibold"
                      : "text-zinc-300"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="h-px bg-white/10 my-0.5" />
            <div className="px-2 py-0.5 text-notch-2xs font-bold uppercase tracking-wider text-zinc-400">
              Position
            </div>
            {(["anchored", "floating", "line"] as PositionMode[]).map((pm) => (
              <button
                key={pm}
                type="button"
                onClick={() => {
                  updateSettings({ positionMode: pm });
                  setCtxMenu(null);
                }}
                className={`px-2 py-1 rounded-notch-control text-left capitalize flex items-center justify-between hover:bg-notch-blue hover:text-white ${
                  settings.positionMode === pm ? "font-bold text-notch-blue" : ""
                }`}
              >
                <span>{pm}</span>
                {settings.positionMode === pm && <span>✓</span>}
              </button>
            ))}

            <div className="h-px bg-white/10 my-0.5" />
            <div className="px-2 py-0.5 text-notch-2xs font-bold uppercase tracking-wider text-zinc-400">
              Look
            </div>
            <div className="grid grid-cols-3 gap-0.5 px-1 pb-0.5">
              {(
                [
                  ["black", "Black"],
                  ["color", "Color"],
                  ["wallpaper", "Wall"],
                  ["glass", "Glass"],
                  ["blur", "Frosted"],
                  ["dock", "Dock"],
                ] as ReadonlyArray<[LookKind, string]>
              ).map(([lk, lbl]) => (
                <button
                  key={lk}
                  type="button"
                  onClick={() => {
                    updateSettings({ notchLook: lk });
                    setCtxMenu(null);
                  }}
                  className={`px-1 py-0.5 rounded-notch-control text-notch-caption hover:bg-notch-blue hover:text-white ${
                    settings.notchLook === lk
                      ? "bg-white/15 font-semibold"
                      : "text-zinc-300"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="h-px bg-white/10 my-0.5" />
            <button
              type="button"
              onClick={() => {
                notch.togglePinned();
                setCtxMenu(null);
              }}
              className="px-2 py-1 rounded-notch-control flex items-center gap-2 hover:bg-notch-blue hover:text-white"
            >
              <Pin className="size-3" />
              {notch.pinned ? "Unpin notch" : "Pin open"}
            </button>
            <button
              type="button"
              onClick={() => {
                notch.openSpecialPage("settings");
                setCtxMenu(null);
              }}
              className="px-2 py-1 rounded-notch-control flex items-center gap-2 hover:bg-notch-blue hover:text-white"
            >
              <Settings className="size-3" />
              Quick Settings
            </button>
            <button
              type="button"
              onClick={() => {
                notch.toggleTucked();
                setCtxMenu(null);
              }}
              className="px-2 py-1 rounded-notch-control flex items-center gap-2 hover:bg-notch-red hover:text-white text-notch-red"
            >
              <EyeOff className="size-3" />
              {notch.tucked ? "Restore notch" : "Hide notch"}
            </button>
          </div>
        )}
      </div>

      {/* Browser-Only Preview Footer Hint */}
      {!isNative && (
        <div className="pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-black/55 border border-white/10 text-notch-xs text-zinc-300 flex items-center gap-3 backdrop-blur-md">
          <span>Tonznook Browser Preview</span>
          <span className="text-zinc-500">·</span>
          <button
            type="button"
            onClick={() =>
              notch.mode === "open"
                ? notch.closeNotch()
                : notch.openNotch({ takeFocus: true })
            }
            className="text-notch-blue font-semibold hover:underline"
          >
            {notch.mode === "open" ? "Close Notch" : "Open Notch"}
          </button>
          <span className="text-zinc-500">·</span>
          <button
            type="button"
            onClick={() => notch.openSpecialPage("settings")}
            className="text-zinc-200 hover:underline"
          >
            Settings
          </button>
        </div>
      )}
    </div>
  );
}
