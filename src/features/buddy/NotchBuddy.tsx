import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cursorPosition, getCurrentWindow } from "@tauri-apps/api/window";
import * as THREE from "three";
import catRaw from "../../assets/buddies/cat.json";
import dogRaw from "../../assets/buddies/dog.json";
import owlRaw from "../../assets/buddies/owl.json";
import {
  demoActions,
  useDemoStore,
} from "../../demo/demoStore";
import {
  catFreeCmd,
  catSkinData,
  isNative,
  keyboardFocus,
  onCatDragEnd,
  onCatSkinChanged,
  type CatPlacePayload,
  type CatSkinUrls,
  type HitRect,
} from "../../platform/windowBridge";
import { updateSettings, type BuddyLook, type TonznookSettings } from "../../settings/store";

const SKIN_POSE_CLS: Record<string, string> = {
  breathe: "animate-csk-breathe",
  bob: "animate-csk-bob",
  nod: "animate-[cskBob_0.72s_ease-in-out_infinite]",
  doze: "animate-csk-doze brightness-88",
  dozed: "translate-y-[2px] scale-y-95 brightness-84",
  sad: "translate-y-[3px] scale-96 saturate-75 brightness-90",
  hop: "animate-csk-hop",
};
import {
  DOCK_LAYOUT,
  WINDOW_BOUNDS,
  type NotchLayout,
  type NotchMode,
} from "../../shell/geometry";
import { Heart, Lightbulb, Maximize2, Send, Sparkles, X } from "../../ui/icons";
import { Field, IconButton, RoundButton } from "../../ui/primitives";
import {
  BASE_RIG,
  VIEW,
  buildBuddy,
  computeBuddyHeading,
  createBuddyCamera,
  createBuddyStage,
  createInitialLook,
  disposeBuddyScene,
  poseBuddy,
  validateRecipe,
  type BuddyRecipe,
  type BuiltBuddy,
} from "./buddyBuilder";

const DEFAULT_LAYOUT: NotchLayout = {
  w: 184,
  h: 36,
  closedH: 36,
  r: 18,
  ear: 14,
  earY: 14,
  gap: 0,
  openW: 540,
  floating: false,
  curveOwn: true,
};

const RECIPES: Record<BuddyLook, BuddyRecipe | null> = {
  cat: (() => {
    const v = validateRecipe(catRaw);
    return v.ok ? v.recipe : null;
  })(),
  dog: (() => {
    const v = validateRecipe(dogRaw);
    return v.ok ? v.recipe : null;
  })(),
  owl: (() => {
    const v = validateRecipe(owlRaw);
    return v.ok ? v.recipe : null;
  })(),
  image: null,
};

const DOZE_SWAY_MS = 12_000;
const SKIN_BREATHE_MS = 12_000;

const THINKING_WORDS: Record<BuddyLook, ReadonlyArray<string>> = {
  cat: [
    "Hmm…",
    "Thinking…",
    "Sniffing around…",
    "Checking your day…",
    "Purring over it…",
    "Almost there…",
  ],
  dog: [
    "Hmm…",
    "Thinking…",
    "Sniffing around…",
    "Checking your day…",
    "Fetching it…",
    "Almost there…",
  ],
  owl: [
    "Hmm…",
    "Thinking…",
    "Hooting over it…",
    "Checking your day…",
    "Pondering…",
    "Almost there…",
  ],
  image: [
    "Hmm…",
    "Thinking…",
    "Checking your day…",
    "Working on it…",
    "Almost there…",
  ],
};

function buddyGreeting(look: BuddyLook, userName: string): string {
  const name = userName.replace(/\s+/g, " ").trim().slice(0, 40);
  const voice = look === "dog" ? "Woof" : look === "owl" ? "Hoo hoo" : "Meow";
  return name
    ? `${voice}, ${name}! Ask me anything. I know your schedule, todos and the weather, and I can set reminders for you.`
    : `${voice}! Ask me anything. I know your schedule, todos and the weather, and I can set reminders for you.`;
}

type SkinSlotName = "idle" | "sleep" | "talk";
type SkinPoseName = "breathe" | "bob" | "nod" | "doze" | "dozed" | "sad" | "hop" | "rest";

interface NotchBuddyProps {
  layout?: NotchLayout;
  settings: TonznookSettings;
  mode: NotchMode;
  dockVisible?: boolean;
  tucked: boolean;
  isFullscreenHidden: boolean;
  resting: boolean;
  free?: boolean;
  freePlace?: CatPlacePayload | null;
  suppressHidden?: boolean;
  onOpenChat: () => void;
  holdOpen: (id: string) => void;
  releaseHold: (id: string) => void;
  onBuddyRectChange?: (rect: HitRect | null) => void;
  onBuddyHitState?: (hit: HitRect | null, vis: boolean) => void;
  onOpenHoverChange?: (hovering: boolean) => void;
}

export function NotchBuddy({
  layout = DEFAULT_LAYOUT,
  settings,
  mode,
  dockVisible = false,
  tucked,
  isFullscreenHidden,
  resting,
  free = false,
  freePlace = null,
  suppressHidden = false,
  onOpenChat,
  holdOpen,
  releaseHold,
  onBuddyRectChange,
  onBuddyHitState,
  onOpenHoverChange,
}: NotchBuddyProps) {
  const demo = useDemoStore();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const skinElRef = useRef<HTMLDivElement | null>(null);

  const [bubbleOpen, setBubbleOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [isAsleep, setIsAsleep] = useState(false);
  const [thinkWordIdx, setThinkWordIdx] = useState(0);
  const [ideaBurst, setIdeaBurst] = useState(false);
  const [hearts, setHearts] = useState<Array<{ id: number; x: number }>>([]);
  const [skinUrls, setSkinUrls] = useState<CatSkinUrls>({
    idle: null,
    sleep: null,
    talk: null,
  });
  const [skinAspect, setSkinAspect] = useState(1);
  const [skinSlot, setSkinSlot] = useState<SkinSlotName>("idle");
  const [skinPose, setSkinPose] = useState<SkinPoseName>("breathe");
  const [carrying, setCarrying] = useState(false);
  const [browserFreePos, setBrowserFreePos] = useState<{ x: number; y: number }>(() => {
    if (settings.catFreePos) return settings.catFreePos;
    if (typeof window !== "undefined") {
      return {
        x: Math.max(16, Math.min(window.innerWidth - 110, window.innerWidth / 2 + 210)),
        y: 74,
      };
    }
    return { x: 560, y: 74 };
  });

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const buddyRef = useRef<BuiltBuddy | null>(null);
  const lookRef = useRef(createInitialLook());
  const lastSigRef = useRef<number[] | null>(null);
  const cursorRef = useRef({ x: WINDOW_BOUNDS.WIDTH / 2, y: 120 });
  const lastMoveRef = useRef(Date.now());
  const dozeAtRef = useRef(0);
  const skinTiltRef = useRef(0);
  const wasIdleRef = useRef(false);
  const bubbleTouchedRef = useRef(Date.now());
  const bubbleOpenRef = useRef(bubbleOpen);
  bubbleOpenRef.current = bubbleOpen;
  const bubbleElRef = useRef<HTMLDivElement | null>(null);
  const [bubbleH, setBubbleH] = useState(148);
  const freePlaceRef = useRef(freePlace);
  freePlaceRef.current = freePlace;
  const hoverSinceRef = useRef(0);
  const heartTimerRef = useRef(0);
  const celebrateUntilRef = useRef(0);
  const wakeFnRef = useRef<(() => void) | null>(null);
  const dragStartRef = useRef<{
    sx: number;
    sy: number;
    bx: number;
    by: number;
    nativeStarted: boolean;
  } | null>(null);
  const draggedRef = useRef(false);
  const carryingRef = useRef(false);
  carryingRef.current = carrying;

  const demoRef = useRef(demo);
  demoRef.current = demo;

  useEffect(() => {
    let cancelled = false;
    void catSkinData()
      .then((bundle) => {
        if (!cancelled) setSkinUrls(bundle.urls);
      })
      .catch(() => {});

    let unlisten: (() => void) | null = null;
    void onCatSkinChanged((bundle) => {
      if (!cancelled) setSkinUrls(bundle.urls);
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [settings.catSkin.at]);

  useEffect(() => {
    if (!free || !settings.catFreePos) return;
    setBrowserFreePos(settings.catFreePos);
  }, [free, settings.catFreePos]);

  useEffect(() => {
    if (!free || !isNative) return;
    let unlisten: (() => void) | null = null;
    void onCatDragEnd(() => {
      dragStartRef.current = null;
      setCarrying(false);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [free]);

  const skinMode = settings.catLook === "image" && Boolean(skinUrls.idle);
  const recipe = RECIPES[settings.catLook] ?? RECIPES.cat;
  const size = Math.max(40, Math.min(140, settings.catSize || 76));
  const rig = recipe?.rig ?? BASE_RIG;

  const waitingFreePlace = free && isNative && !freePlace;
  const hidden = free
    ? !settings.catEnabled ||
      suppressHidden ||
      isFullscreenHidden ||
      waitingFreePlace ||
      (settings.catHideWhenOpen && mode === "open")
    : !settings.catEnabled ||
      suppressHidden ||
      tucked ||
      isFullscreenHidden ||
      (settings.catHideWhenOpen && mode === "open") ||
      demo.data.teleprompter.stripOpen;

  const clickable = !hidden && (settings.catChat || free);

  const skinBoxW = skinMode
    ? skinAspect >= 1
      ? size
      : Math.max(24, size * skinAspect)
    : size;
  const skinBoxH = skinMode
    ? skinAspect >= 1
      ? Math.max(24, size / skinAspect)
      : size
    : size;

  // Compute deterministic coordinates directly from layout (poni-frontend place())
  // or from Free Mode screen placement so tick() never needs getBoundingClientRect().
  const centerX = WINDOW_BOUNDS.WIDTH / 2 + (layout.centerOffset ?? 0);
  const boxLeft = centerX - layout.w / 2;
  const boxRight = centerX + layout.w / 2;
  const boxBottom = tucked
    ? 10
    : mode === "open" && dockVisible
      ? layout.gap + layout.h + DOCK_LAYOUT.GAP + DOCK_LAYOUT.HEIGHT
      : layout.gap + layout.h;

  let slotX: number;
  if (free) {
    slotX = isNative && freePlace ? freePlace.x : browserFreePos.x;
  } else if (layout.w < size * 1.4 || settings.catSide === "center") {
    slotX = (boxLeft + boxRight) / 2 - size / 2;
  } else if (settings.catSide === "left") {
    slotX = boxLeft + size * 0.15;
  } else {
    slotX = boxRight - size * 1.15;
  }

  const topOverlapFrac = free ? 0 : mode === "open" && dockVisible ? 0.16 : 0.22;
  const slotY = free
    ? isNative && freePlace
      ? freePlace.y
      : browserFreePos.y
    : boxBottom - size * topOverlapFrac;

  const x = skinMode
    ? slotX + (size - skinBoxW) / 2
    : slotX;
  const y = skinMode
    ? free
      ? slotY + (size - skinBoxH) / 2
      : boxBottom - 3
    : slotY;

  const [hL, hT, hR, hB] = rig.hit;
  const hitLeft = skinMode ? 0 : Math.round(hL * skinBoxW);
  const hitTop = skinMode
    ? free
      ? 0
      : 3
    : Math.ceil(Math.max(hT, topOverlapFrac) * size) + 1;
  const hitW = skinMode ? Math.max(20, Math.round(skinBoxW)) : Math.max(16, Math.round((hR - hL) * size));
  const hitH = skinMode ? Math.max(20, Math.round(skinBoxH) - hitTop) : Math.max(16, Math.round(hB * size) - hitTop);

  const coordsRef = useRef({ x, y, w: skinBoxW, h: skinBoxH, size });
  coordsRef.current = { x, y, w: skinBoxW, h: skinBoxH, size };

  const vpW = typeof window !== "undefined" ? window.innerWidth : WINDOW_BOUNDS.WIDTH;
  const vpH = typeof window !== "undefined" ? window.innerHeight : WINDOW_BOUNDS.HEIGHT;
  const freeArea = free
    ? isNative && freePlace
      ? freePlace.area
      : { left: 0, top: 0, w: vpW, h: vpH }
    : { left: 0, top: 0, w: WINDOW_BOUNDS.WIDTH, h: WINDOW_BOUNDS.HEIGHT };

  const freeUp = free
    ? isNative && freePlace
      ? freePlace.up
      : y > vpH * 0.58
    : false;

  const BUBBLE_W = 290;

  useLayoutEffect(() => {
    const el = bubbleElRef.current;
    if (!bubbleOpen || !el) return;
    const syncHeight = () => {
      const h = el.offsetHeight;
      if (h > 0) setBubbleH((prev) => (Math.abs(prev - h) > 0.5 ? h : prev));
    };
    syncHeight();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(syncHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bubbleOpen]);

  const bubbleOnLeft = free
    ? isNative && freePlace
      ? freePlace.side === "right"
      : x + skinBoxW / 2 > vpW / 2
    : settings.catSide === "right" || x + skinBoxW / 2 > WINDOW_BOUNDS.WIDTH / 2;

  const virtX = skinMode ? x + skinBoxW / 2 - size / 2 : x;
  const virtY = skinMode ? y + skinBoxH * 0.45 - size * 0.45 : y;

  const desiredBxAbs = bubbleOnLeft
    ? skinMode
      ? x - BUBBLE_W - 8
      : virtX - BUBBLE_W + size * 0.12
    : skinMode
      ? x + skinBoxW + 8
      : virtX + size * 0.88;
  const clampedBxAbs = Math.max(
    freeArea.left + 8,
    Math.min(freeArea.left + freeArea.w - BUBBLE_W - 8, desiredBxAbs),
  );
  const bubbleLeft = Math.round(clampedBxAbs - x);

  const rawByAbs = free
    ? freeUp
      ? virtY + size * 0.82 - bubbleH
      : virtY + size * 0.18
    : virtY + size * 0.16;
  const minByAbs = free
    ? freeArea.top + 4
    : mode === "open"
      ? Math.round(y + Math.ceil(topOverlapFrac * size) + 4)
      : 8;
  const maxByAbs = Math.max(
    minByAbs,
    freeArea.top + freeArea.h - bubbleH - 4,
  );
  const clampedByAbs = Math.max(minByAbs, Math.min(rawByAbs, maxByAbs));
  const bubbleTop = Math.round(clampedByAbs - y);

  // Align tail square vertically with Buddy's head while keeping it cleanly on the bubble's side edge.
  const headAnchorY = virtY + size * 0.4;
  const bubbleTailY = Math.round(
    Math.max(12, Math.min(Math.max(12, bubbleH - 26), headAnchorY - clampedByAbs)),
  );

  useEffect(() => {
    if (hidden && bubbleOpen) {
      setBubbleOpen(false);
    }
  }, [hidden, bubbleOpen]);

  useEffect(() => {
    if (!bubbleOpen) {
      if (free || mode !== "open") {
        void keyboardFocus(false);
      }
      return;
    }
    if (!free) holdOpen("buddy-bubble");
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setBubbleOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (!free) releaseHold("buddy-bubble");
    };
  }, [bubbleOpen, free, holdOpen, mode, releaseHold]);

  // Report tight Buddy (+ Speech Bubble when open) bounds so compact clicks & open hover stay solid.
  useEffect(() => {
    if (!onBuddyRectChange && !onBuddyHitState) return;
    const needsHit =
      !hidden && (free || mode === "open" || settings.catChat || bubbleOpen);
    if (!needsHit) {
      onBuddyRectChange?.(null);
      onBuddyHitState?.(null, false);
      return;
    }

    let x1 = x + hitLeft;
    let y1 = y + hitTop;
    let x2 = x1 + hitW;
    let y2 = y1 + hitH;

    if (bubbleOpen) {
      const bx = x + bubbleLeft;
      const by = y + bubbleTop;
      x1 = Math.min(x1, bx);
      y1 = Math.min(y1, by);
      x2 = Math.max(x2, bx + BUBBLE_W);
      y2 = Math.max(y2, by + bubbleH);
    }

    const boundW = free ? vpW : WINDOW_BOUNDS.WIDTH;
    const boundH = free ? vpH : WINDOW_BOUNDS.HEIGHT;
    const cx1 = Math.max(0, Math.round(x1));
    const cy1 = Math.max(0, Math.round(y1));
    const cx2 = Math.min(boundW, Math.round(x2));
    const cy2 = Math.min(boundH, Math.round(y2));
    const rect: HitRect = {
      x: cx1,
      y: cy1,
      w: Math.max(0, cx2 - cx1),
      h: Math.max(0, cy2 - cy1),
    };
    onBuddyRectChange?.(rect);
    onBuddyHitState?.(rect, true);
  }, [
    BUBBLE_W,
    bubbleH,
    bubbleLeft,
    bubbleOpen,
    bubbleTop,
    free,
    hidden,
    hitH,
    hitLeft,
    hitTop,
    hitW,
    mode,
    onBuddyHitState,
    onBuddyRectChange,
    settings.catChat,
    vpH,
    vpW,
    x,
    y,
  ]);

  useEffect(() => {
    return () => {
      onBuddyRectChange?.(null);
      onBuddyHitState?.(null, false);
    };
  }, [onBuddyHitState, onBuddyRectChange]);

  // Wake buddy when chat answers or music/chat state changes.
  useEffect(() => {
    if (demo.lastAnsweredAt > 0) {
      celebrateUntilRef.current = Date.now() + 900;
      lastMoveRef.current = Date.now();
      setIdeaBurst(true);
      const t = window.setTimeout(() => setIdeaBurst(false), 950);
      wakeFnRef.current?.();
      return () => window.clearTimeout(t);
    }
    wakeFnRef.current?.();
  }, [demo.lastAnsweredAt, demo.data.media.playing, demo.data.chats.pending]);

  // Done-day cheer (Poni `cat.js` cheer()): two hops with ears up + 6 floating hearts.
  const lastCheerHandledRef = useRef(0);
  useEffect(() => {
    if (demo.lastCheerAt <= 0 || demo.lastCheerAt === lastCheerHandledRef.current) {
      return;
    }
    lastCheerHandledRef.current = demo.lastCheerAt;
    if (hidden || !settings.catEnabled) return;

    const timers: number[] = [];
    const hop = () => {
      celebrateUntilRef.current = Date.now() + 900;
      lastMoveRef.current = Date.now();
      wakeFnRef.current?.();
    };
    hop();
    timers.push(window.setTimeout(hop, 960));

    for (let k = 0; k < 6; k++) {
      timers.push(
        window.setTimeout(() => {
          const id = Date.now() + Math.random();
          const hxOff = Math.round(Math.random() * 30 - 15);
          setHearts((prev) => [...prev.slice(-6), { id, x: hxOff }]);
          timers.push(
            window.setTimeout(() => {
              setHearts((prev) => prev.filter((h) => h.id !== id));
            }, 1400),
          );
        }, k * 260),
      );
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [demo.lastCheerAt, hidden, settings.catEnabled]);

  // Rotate thinking bubble status words every 1700ms (Poni `cat.js`).
  useEffect(() => {
    if (!demo.data.chats.pending) {
      setThinkWordIdx(0);
      return;
    }
    const id = window.setInterval(() => {
      setThinkWordIdx((i) => i + 1);
    }, 1700);
    return () => window.clearInterval(id);
  }, [demo.data.chats.pending]);

  // Initialize Three.js WebGLRenderer once & rebuild buddy mesh when character/palette/size changes.
  useEffect(() => {
    if (skinMode || !settings.catEnabled || !recipe) {
      if (sceneRef.current) {
        disposeBuddyScene(sceneRef.current);
        sceneRef.current = null;
      }
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
      buddyRef.current = null;
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    if (
      rendererRef.current &&
      rendererRef.current.domElement !== canvas
    ) {
      rendererRef.current.dispose();
      rendererRef.current = null;
    }

    if (!rendererRef.current) {
      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      rendererRef.current = renderer;
      cameraRef.current = createBuddyCamera();
    }

    const renderer = rendererRef.current;
    renderer.setSize(size, size, false);

    if (sceneRef.current) {
      disposeBuddyScene(sceneRef.current);
    }

    const built = buildBuddy(recipe, settings.catColor);
    buddyRef.current = built;
    const scene = createBuddyStage(built);
    sceneRef.current = scene;
    lastSigRef.current = null;

    if (cameraRef.current) {
      renderer.render(scene, cameraRef.current);
    }
    wakeFnRef.current?.();
  }, [recipe, settings.catColor, settings.catEnabled, size, skinMode]);

  // Dispose GPU resources cleanly on unmount.
  useEffect(() => {
    return () => {
      if (sceneRef.current) {
        disposeBuddyScene(sceneRef.current);
        sceneRef.current = null;
      }
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
    };
  }, []);

  // Animation loop + global desktop cursor tracking (Tauri cursorPosition() when native).
  useEffect(() => {
    if (hidden || resting || isFullscreenHidden || !settings.catEnabled) {
      wakeFnRef.current = null;
      return;
    }

    let raf = 0;
    let wakeTimer = 0;
    let frameIdx = 0;
    let nextBlink = Date.now() + 2400;
    let blinkUntil = 0;
    let nextTwitch = Date.now() + 4200;
    let twitch = { ear: 0, until: 0 };
    let disposed = false;

    const scheduleTick = () => {
      if (disposed || raf) return;
      raf = window.requestAnimationFrame(tick);
    };

    const wake = () => {
      if (disposed) return;
      if (wakeTimer) {
        window.clearTimeout(wakeTimer);
        wakeTimer = 0;
      }
      scheduleTick();
    };
    wakeFnRef.current = wake;

    const updateCursor = (nx: number, ny: number) => {
      const prev = cursorRef.current;
      if (Math.abs(nx - prev.x) > 0.5 || Math.abs(ny - prev.y) > 0.5) {
        cursorRef.current = { x: nx, y: ny };
        lastMoveRef.current = Date.now();
        wake();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      updateCursor(e.clientX, e.clientY);
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    // Global Windows desktop cursor tracking (continues working while WebView2 is click-through).
    let pollTimer = 0;
    let cachedWinPos: { x: number; y: number } | null = null;
    let lastWinFetch = 0;
    let polling = false;

      if (isNative) {
      const win = getCurrentWindow();
      let lastPlaceKey = "";
      const pollDesktopCursor = async () => {
        if (disposed || polling) return;
        polling = true;
        try {
          const now = Date.now();
          const fp = freePlaceRef.current;
          const placeKey = fp ? `${fp.winX},${fp.winY}` : "";
          if (placeKey !== lastPlaceKey) {
            lastPlaceKey = placeKey;
            cachedWinPos = null;
          }
          if (!cachedWinPos || now - lastWinFetch > (carryingRef.current ? 40 : 1200)) {
            const wp = await win.outerPosition();
            cachedWinPos = { x: wp.x, y: wp.y };
            lastWinFetch = now;
          }
          const pt = await cursorPosition();
          if (!disposed && cachedWinPos) {
            const dpr = window.devicePixelRatio || 1;
            updateCursor(
              (pt.x - cachedWinPos.x) / dpr,
              (pt.y - cachedWinPos.y) / dpr,
            );
          }
        } catch {
          // Ignore transient window query errors.
        } finally {
          polling = false;
        }
      };

      void pollDesktopCursor();
      pollTimer = window.setInterval(() => {
        void pollDesktopCursor();
      }, 36);
    }

    let stillFrames = 0;
    const tick = (t: number) => {
      raf = 0;
      if (disposed) return;
      frameIdx++;
      if (frameIdx & 1) {
        scheduleTick();
        return;
      }

      const now = Date.now();
      const { x: bx, y: by, w: bw, h: bh, size: bSize } = coordsRef.current;
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const built = buddyRef.current;
      if (!skinMode && (!renderer || !scene || !camera || !built)) return;

      const liftRatio = built ? (built.rig.y - BASE_RIG.y) / VIEW : 0;
      const hx = bx + (skinMode ? bw / 2 : bSize / 2);
      const hy = by + (skinMode ? bh * 0.45 : bSize * (0.55 - liftRatio));
      const dx = cursorRef.current.x - hx;
      const dy = cursorRef.current.y - hy;

      const idle = settings.catSleep && now - lastMoveRef.current > 45_000;
      if (idle && !wasIdleRef.current) dozeAtRef.current = now;
      wasIdleRef.current = idle;
      setIsAsleep((prev) => (prev !== idle ? idle : prev));

      const hovering =
        Math.abs(dx) < (skinMode ? bw * 0.48 : bSize * 0.42) &&
        Math.abs(dy) < (skinMode ? bh * 0.48 : bSize * 0.45);
      if (hovering) {
        if (!hoverSinceRef.current) hoverSinceRef.current = now;
      } else {
        hoverSinceRef.current = 0;
      }

      const d = demoRef.current;
      const thinking = d.data.chats.pending;
      if (thinking) lastMoveRef.current = now;

      if (bubbleOpenRef.current) {
        const bRect = bubbleElRef.current?.getBoundingClientRect();
        const overBubble =
          bRect &&
          cursorRef.current.x >= bRect.left &&
          cursorRef.current.x <= bRect.right &&
          cursorRef.current.y >= bRect.top &&
          cursorRef.current.y <= bRect.bottom;
        const inputFocused =
          document.activeElement ===
          bubbleElRef.current?.querySelector("input");
        if (overBubble || hovering || thinking || inputFocused) {
          bubbleTouchedRef.current = now;
        } else if (now - bubbleTouchedRef.current > 30_000) {
          setBubbleOpen(false);
        }
      }

      const petted =
        hoverSinceRef.current > 0 && now - hoverSinceRef.current > 700;
      if (petted && now - heartTimerRef.current > 450) {
        heartTimerRef.current = now;
        const id = now + Math.random();
        const hxOff = Math.round(Math.random() * 30 - 15);
        setHearts((prev) => [...prev.slice(-4), { id, x: hxOff }]);
        window.setTimeout(() => {
          setHearts((prev) => prev.filter((h) => h.id !== id));
        }, 1400);
      }

      const sway = idle && now - dozeAtRef.current < DOZE_SWAY_MS;
      const music = d.data.media.active && d.data.media.playing && !idle;

      if (skinMode) {
        const talking = thinking || now - d.lastAnsweredAt < 2500;
        const nextSlot: SkinSlotName =
          idle && skinUrls.sleep ? "sleep" : talking && skinUrls.talk ? "talk" : "idle";
        setSkinSlot((prev) => (prev === nextSlot ? prev : nextSlot));

        const nextPose: SkinPoseName =
          now < celebrateUntilRef.current
            ? "hop"
            : thinking
              ? "nod"
              : idle
                ? sway
                  ? "doze"
                  : "dozed"
                : music
                  ? "bob"
                  : now - lastMoveRef.current < SKIN_BREATHE_MS
                    ? "breathe"
                    : "rest";
        setSkinPose((prev) => (prev === nextPose ? prev : nextPose));

        const targetTilt =
          !idle && !thinking
            ? Math.round(
                -computeBuddyHeading(BASE_RIG, lookRef.current, { x: dx, y: dy }).yaw * 9 * 10,
              ) / 10
            : 0;
        const nextTilt = skinTiltRef.current + (targetTilt - skinTiltRef.current) * 0.2;
        const tiltChanged = Math.abs(nextTilt - skinTiltRef.current) > 0.08;
        skinTiltRef.current = Math.abs(targetTilt - nextTilt) < 0.05 ? targetTilt : nextTilt;
        if (skinElRef.current) {
          skinElRef.current.style.rotate = `${skinTiltRef.current.toFixed(1)}deg`;
        }

        const busySkin = thinking || hovering || carryingRef.current || tiltChanged;
        stillFrames = busySkin ? 0 : stillFrames + 1;
        if (stillFrames < 3) {
          scheduleTick();
        } else {
          const soon = Math.min(
            settings.catSleep && !idle ? lastMoveRef.current + 45_050 : Infinity,
            !idle && now - lastMoveRef.current < SKIN_BREATHE_MS
              ? lastMoveRef.current + SKIN_BREATHE_MS + 50
              : Infinity,
            idle && now - dozeAtRef.current < DOZE_SWAY_MS
              ? dozeAtRef.current + DOZE_SWAY_MS + 50
              : Infinity,
            bubbleOpenRef.current ? bubbleTouchedRef.current + 30_050 : Infinity,
          );
          if (Number.isFinite(soon)) {
            wakeTimer = window.setTimeout(wake, Math.max(50, soon - now));
          }
        }
        return;
      }

      if (!renderer || !scene || !camera || !built) return;

      if (now > nextBlink) {
        blinkUntil = now + 130;
        nextBlink = now + 2200 + Math.random() * 4200;
      }
      if (now > nextTwitch) {
        if (!idle && built.ears.length > 0) {
          twitch = {
            ear: Math.floor(Math.random() * built.ears.length),
            until: now + 220,
          };
        }
        nextTwitch = now + 4000 + Math.random() * 7000;
      }

      const near = Math.hypot(dx, dy) < 160;
      const busy =
        thinking ||
        hovering ||
        sway ||
        music ||
        now < celebrateUntilRef.current ||
        now < blinkUntil ||
        now < twitch.until;

      const sig = poseBuddy(built, lookRef.current, {
        t,
        at: { x: dx, y: dy },
        idle,
        sway,
        thinking,
        sad: false,
        music,
        near,
        petted,
        blink: now < blinkUntil,
        squint: petted || now - d.lastAnsweredAt < 1400,
        hop:
          now < celebrateUntilRef.current
            ? 1 - (celebrateUntilRef.current - now) / 900
            : -1,
        twitch: now < twitch.until ? twitch.ear : -1,
      });

      const prevSig = lastSigRef.current;
      const changed =
        !prevSig ||
        sig.some((val, i) => Math.abs(val - prevSig[i]) > 0.002);

      if (changed && !(idle && (frameIdx & 3))) {
        lastSigRef.current = sig;
        renderer.render(scene, camera);
      }

      stillFrames = busy || changed ? 0 : stillFrames + 1;
      if (stillFrames < 3) {
        scheduleTick();
      } else {
        const soon = Math.min(
          idle ? Infinity : nextBlink,
          idle ? Infinity : nextTwitch,
          settings.catSleep && !idle
            ? lastMoveRef.current + 45_050
            : Infinity,
          idle && now - dozeAtRef.current < DOZE_SWAY_MS
            ? dozeAtRef.current + DOZE_SWAY_MS + 50
            : Infinity,
          bubbleOpenRef.current
            ? bubbleTouchedRef.current + 30_050
            : Infinity,
        );
        if (Number.isFinite(soon)) {
          wakeTimer = window.setTimeout(wake, Math.max(50, soon - now));
        }
      }
    };

    wake();

    return () => {
      disposed = true;
      wakeFnRef.current = null;
      if (raf) window.cancelAnimationFrame(raf);
      if (wakeTimer) window.clearTimeout(wakeTimer);
      if (pollTimer) window.clearInterval(pollTimer);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, [
    hidden,
    isFullscreenHidden,
    resting,
    settings.catEnabled,
    settings.catSleep,
    settings.displayMonitor,
    settings.displayOffset,
    skinMode,
    skinUrls.sleep,
    skinUrls.talk,
  ]);

  const activeThread = useMemo(
    () =>
      demo.data.chats.threads.find(
        (t) => t.id === demo.data.chats.activeThreadId,
      ) ?? demo.data.chats.threads[0],
    [demo.data.chats.activeThreadId, demo.data.chats.threads],
  );

  const lastAssistantMsg = useMemo(
    () =>
      [...(activeThread?.messages ?? [])]
        .reverse()
        .find((m) => m.role === "assistant"),
    [activeThread],
  );

  if (!settings.catEnabled) return null;

  const lift = skinMode ? 0 : ((rig.y - BASE_RIG.y) / VIEW) * size;
  const zzzLeft = skinMode ? skinBoxW * 0.5 + size * 0.28 : size * 0.78;
  const zzzTop = skinMode ? skinBoxH * 0.45 - size * 0.05 : size * 0.45 - lift;
  const heartsLeft = skinMode ? skinBoxW * 0.5 : size * 0.5;
  const heartsTop = skinMode ? skinBoxH * 0.55 : size * 0.55 - lift;
  const opacity = Math.max(0.2, Math.min(1, settings.catOpacity / 100));

  const interactiveCanvas = clickable || (!hidden && (free || mode === "open"));
  const finishDrag = () => {
    const d = dragStartRef.current;
    dragStartRef.current = null;
    if (!d) return;
    setCarrying(false);
    if (draggedRef.current) {
      if (isNative) {
        if (d.nativeStarted) void catFreeCmd("drag", { action: "end" });
      } else {
        setBrowserFreePos((pos) => {
          updateSettings({ catFreePos: pos });
          return pos;
        });
      }
    }
  };

  return (
    <div
      className={`notch-buddy-wrap pointer-events-none absolute top-0 left-0 z-10 transition-[opacity,transform] duration-[0.4s,var(--dur)] ease-[ease,var(--spring)] drop-shadow-[0_2px_4px_rgba(0,0,0,0.22)] motion-reduce:transition-none! motion-reduce:animate-none! ${
        hidden ? "opacity-0" : "opacity-100"
      } ${free ? "fixed" : ""} ${free && !carrying ? "cursor-grab" : ""} ${
        carrying ? "cursor-grabbing" : ""
      }`}
      style={{
        width: skinBoxW,
        height: skinBoxH,
        zIndex: mode === "open" && !bubbleOpen ? 5 : 10,
        transform: `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`,
        transition: carrying ? "none" : undefined,
      }}
    >
      {skinMode ? (
        <div
          ref={skinElRef}
          className="pointer-events-none relative size-full select-none"
          style={{ opacity }}
        >
          <div
            className={`relative size-full transition-[transform,filter] duration-350 ease-smooth motion-reduce:animate-none! motion-reduce:transition-none! ${
              free ? "origin-center" : "origin-top"
            } ${SKIN_POSE_CLS[skinPose] ?? ""} ${carrying ? "scale-106" : ""}`}
          >
            {skinUrls.idle && (
              <img
                src={skinUrls.idle}
                alt="Custom buddy idle"
                draggable={false}
                onLoad={(e) => {
                  const nw = e.currentTarget.naturalWidth;
                  const nh = e.currentTarget.naturalHeight;
                  if (nw > 0 && nh > 0) setSkinAspect(nw / nh);
                }}
                className={`pointer-events-none absolute inset-0 size-full object-contain transition-opacity duration-250 [-webkit-user-drag:none] ${
                  skinSlot === "idle" ? "opacity-100" : "opacity-0"
                }`}
              />
            )}
            {skinUrls.sleep && (
              <img
                src={skinUrls.sleep}
                alt="Custom buddy sleep"
                draggable={false}
                className={`pointer-events-none absolute inset-0 size-full object-contain transition-opacity duration-250 [-webkit-user-drag:none] ${
                  skinSlot === "sleep" ? "opacity-100" : "opacity-0"
                }`}
              />
            )}
            {skinUrls.talk && (
              <img
                src={skinUrls.talk}
                alt="Custom buddy talk"
                draggable={false}
                className={`pointer-events-none absolute inset-0 size-full object-contain transition-opacity duration-250 [-webkit-user-drag:none] ${
                  skinSlot === "talk" ? "opacity-100" : "opacity-0"
                }`}
              />
            )}
          </div>
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          style={{
            width: size,
            height: size,
            opacity,
          }}
          className="block pointer-events-none"
        />
      )}

      {/* Tight interactive hitbox strictly below notch / floating action dock */}
      {interactiveCanvas && (
        <div
          role={clickable ? "button" : undefined}
          tabIndex={-1}
          aria-label={clickable ? "Toggle mini AI assistant" : undefined}
          onMouseEnter={() => {
            if (!free && mode === "open") onOpenHoverChange?.(true);
          }}
          onMouseLeave={() => {
            if (!free && mode === "open") onOpenHoverChange?.(false);
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            draggedRef.current = false;
            if (!free) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragStartRef.current = {
              sx: e.clientX,
              sy: e.clientY,
              bx: slotX,
              by: slotY,
              nativeStarted: false,
            };
          }}
          onPointerMove={(e) => {
            const st = dragStartRef.current;
            if (!st || !free) return;
            const ddx = e.clientX - st.sx;
            const ddy = e.clientY - st.sy;
            if (!draggedRef.current) {
              if (Math.hypot(ddx, ddy) <= 5) return;
              draggedRef.current = true;
              setCarrying(true);
              if (bubbleOpen) setBubbleOpen(false);
              if (isNative) {
                st.nativeStarted = true;
                void catFreeCmd("drag", { action: "start" });
              }
            }
            if (!isNative) {
              const nx = Math.max(8, Math.min(vpW - size - 8, Math.round(st.bx + ddx)));
              const ny = Math.max(8, Math.min(vpH - size - 8, Math.round(st.by + ddy)));
              setBrowserFreePos({ x: nx, y: ny });
            }
          }}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onLostPointerCapture={finishDrag}
          onClick={(e) => {
            e.stopPropagation();
            if (draggedRef.current) {
              draggedRef.current = false;
              return;
            }
            if (clickable && settings.catChat) {
              bubbleTouchedRef.current = Date.now();
              setBubbleOpen((prev) => !prev);
            }
          }}
          style={{
            left: hitLeft,
            top: hitTop,
            width: hitW,
            height: hitH,
          }}
          className={`absolute pointer-events-auto ${
            free ? (carrying ? "cursor-grabbing" : "cursor-grab") : clickable ? "cursor-pointer" : ""
          }`}
        />
      )}

      {/* Thinking thought cloud / answer lightbulb spark (#catThink, away from bubble) */}
      {(demo.data.chats.pending || ideaBurst) && !hidden && (
        <div
          className="pointer-events-none absolute flex flex-col items-center"
          style={{
            left: (bubbleOpen ? !bubbleOnLeft : bubbleOnLeft)
              ? skinBoxW * 0.08
              : skinBoxW * 0.78,
            top: skinMode ? skinBoxH * 0.14 : size * 0.24 - lift,
            transform: (bubbleOpen ? !bubbleOnLeft : bubbleOnLeft)
              ? "scaleX(-1)"
              : undefined,
          }}
        >
          <div className="animate-think-bob w-[22px] h-[18px] rounded-full bg-[#242429]/95 border border-white/15 shadow-md grid place-items-center text-white">
            {ideaBurst && !demo.data.chats.pending ? (
              <Lightbulb className="size-2.5 text-notch-yellow" />
            ) : (
              <span className="flex items-center gap-0.5">
                <span className="size-[3px] rounded-full bg-white/80 animate-pulse" />
                <span className="size-[3px] rounded-full bg-white/80 animate-pulse [animation-delay:150ms]" />
                <span className="size-[3px] rounded-full bg-white/80 animate-pulse [animation-delay:300ms]" />
              </span>
            )}
          </div>
          <span className="animate-think-puff size-[6px] rounded-full bg-[#242429]/95 border border-white/15 -mt-0.5" />
          <span className="size-[4px] rounded-full bg-[#242429]/95 border border-white/15 mt-0.5" />
        </div>
      )}

      {/* Sleep Zzz */}
      {isAsleep && !hidden && (
        <div
          className="pointer-events-none absolute font-extrabold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]"
          style={{
            left: zzzLeft,
            top: zzzTop,
          }}
        >
          <span className="absolute text-notch-micro anim-zzz">z</span>
          <span
            className="absolute text-notch-xs anim-zzz"
            style={{ animationDelay: "1s" }}
          >
            z
          </span>
          <span
            className="absolute text-[14px] anim-zzz"
            style={{ animationDelay: "2s" }}
          >
            Z
          </span>
        </div>
      )}

      {/* Pet hearts */}
      <div
        className="pointer-events-none absolute"
        style={{ left: heartsLeft, top: heartsTop }}
      >
        {hearts.map((h) => (
          <Heart
            key={h.id}
            className="size-3 text-[#ff5c8a] fill-current absolute anim-heart"
            style={{ left: h.x }}
          />
        ))}
      </div>

      {/* Speech Chat Bubble */}
      {bubbleOpen && !hidden && (
        <div
          ref={bubbleElRef}
          onClick={(e) => e.stopPropagation()}
          className={`animate-page-in pointer-events-auto absolute z-30 w-[290px] rounded-notch-card bg-[#1c1c20] text-[#f5f5f7] border border-white/10 shadow-[0_12px_34px_rgba(0,0,0,0.55)] py-2.5 pl-3 pr-2.5 flex flex-col gap-2 text-notch-base after:content-[""] after:absolute after:top-(--tail-y,20px) after:size-3 after:bg-[#1c1c20] after:rotate-45 ${
            bubbleOnLeft
              ? "after:right-[-6px] after:border-t after:border-r after:border-white/10"
              : "after:left-[-6px] after:border-b after:border-l after:border-white/10"
          }`}
          style={{
            left: bubbleLeft,
            top: bubbleTop,
            ["--tail-y" as string]: `${bubbleTailY}px`,
          }}
        >
          <div className="flex items-center justify-between text-notch-sm text-[#a0a0a8]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <Sparkles className="size-3.5 text-notch-purple" />
              Ask me
            </span>
            <span className="inline-flex items-center gap-1">
              <IconButton
                size="chip"
                onClick={() => {
                  setBubbleOpen(false);
                  onOpenChat();
                }}
                title="Continue in AI Chat"
                className="text-inherit! hover:bg-white/10! hover:text-white!"
              >
                <Maximize2 className="size-3" />
              </IconButton>
              <IconButton
                size="chip"
                onClick={() => setBubbleOpen(false)}
                title="Close"
                className="text-inherit! hover:bg-white/10! hover:text-white!"
              >
                <X className="size-3" />
              </IconButton>
            </span>
          </div>

          <div className="max-h-[160px] overflow-y-auto thin-scrollbar text-notch-base leading-[1.45] select-text">
            {demo.data.chats.pending ? (
              <div className="flex items-center gap-2 py-1">
                <span className="anim-shimmer font-semibold">
                  {(THINKING_WORDS[settings.catLook] ?? THINKING_WORDS.cat)[
                    thinkWordIdx %
                      (THINKING_WORDS[settings.catLook] ?? THINKING_WORDS.cat).length
                  ]}
                </span>
              </div>
            ) : lastAssistantMsg ? (
              <p className="bidi-plain text-[#f5f5f7]">
                {lastAssistantMsg.content}
              </p>
            ) : (
              <p className="text-[#9e9ea7]">
                {buddyGreeting(settings.catLook, settings.userName)}
              </p>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!prompt.trim() || demo.data.chats.pending) return;
              if (free && isNative) {
                void catFreeCmd("send", { text: prompt });
              } else {
                demoActions.sendChatMessage(prompt);
              }
              setPrompt("");
            }}
            className="flex items-center gap-1.5"
          >
            <Field
              uiSize="lg"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onFocus={() => void keyboardFocus(true)}
              onBlur={() => {
                if (mode !== "open") void keyboardFocus(false);
              }}
              placeholder="Ask anything…"
              className="flex-1 min-w-0 bg-white/[0.07]! focus:border-notch-blue/60! focus:bg-white/[0.07]! text-white! placeholder:text-zinc-500!"
            />
            <RoundButton
              type="submit"
              size="md"
              active
              disabled={!prompt.trim() || demo.data.chats.pending}
            >
              <Send className="size-3" />
            </RoundButton>
          </form>
        </div>
      )}
    </div>
  );
}
