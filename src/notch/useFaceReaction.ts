import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { isNative, subscribeFaceInput, type FaceCoverage, type FacePointer } from "../platform/windowBridge";
import { FACE_CHEER_PEAK_MS, type FaceToast } from "./Face";
import { getFaceGaze, isFaceNear, stepFaceGaze, type FaceRoom } from "./faceGaze";

export type IdlePose = "idle" | "blink" | "sleep" | "peek" | "wave" | "pet" | "curious" | "focus";

const SLEEP_AFTER = 45_000;
const APPROACH_DWELL_MS = 130;
const HOVER_RECENTER_MS = 180;
const priorities: Record<IdlePose, number> = {
  idle: 0, focus: 0, blink: 1, sleep: 1, peek: 2, wave: 3, pet: 3, curious: 4,
};

interface Reaction {
  pose: IdlePose;
  until: number;
}

export function useFaceReaction({
  enabled,
  tracking,
  suspended,
  hovering,
  idle,
  toast,
  bannerId,
  fxCelebrate,
  rowRef,
  compactWidth,
  compactHeight,
  room,
  onBurst,
}: {
  enabled: boolean;
  tracking: boolean;
  suspended: boolean;
  hovering: boolean;
  idle: boolean;
  toast: FaceToast | null;
  bannerId?: string;
  fxCelebrate: boolean;
  rowRef: RefObject<HTMLDivElement | null>;
  compactWidth: number;
  compactHeight: number;
  room: FaceRoom;
  onBurst: (id: string, hand: SVGRectElement) => void;
}) {
  const artRef = useRef<SVGSVGElement>(null);
  const handRef = useRef<SVGRectElement>(null);
  const noticeSink = useRef<((until: number) => void) | null>(null);
  const group = useRef<string | undefined>(undefined);
  const pending = useRef<{ id: string; until: number } | null>(null);
  const [pose, setPose] = useState<IdlePose>("idle");
  const [nearPointer, setNearPointer] = useState(false);
  const [glowNear, setGlowNear] = useState(false);
  const roomRef = useRef(room);
  const compactRef = useRef({ width: compactWidth, height: compactHeight });
  const refreshGaze = useRef<(() => void) | null>(null);
  const lastPointerRef = useRef<FacePointer | undefined>(undefined);
  const nearRef = useRef(false);
  const greetedRef = useRef(false);
  const glowReadyRef = useRef(false);
  const recenterRef = useRef<Animation | null>(null);
  const [reduced, setReduced] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const id = toast?.reaction.id;
  const kind = toast?.reaction.kind;
  const completionToast = kind === "todo" || kind === "countdown";

  useLayoutEffect(() => () => {
    recenterRef.current?.cancel();
  }, []);

  useLayoutEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useLayoutEffect(() => {
    setPose("idle");
    const art = artRef.current;
    const row = rowRef.current;
    if (!tracking || !art || !row) {
      setNearPointer(false);
      setGlowNear(false);
      if (!suspended) {
        if (!enabled) {
          lastPointerRef.current = undefined;
          nearRef.current = false;
          greetedRef.current = false;
          glowReadyRef.current = false;
        }
        recenterRef.current?.cancel();
        recenterRef.current = null;
        return;
      }
      // Hover itself consumes this visit, even if the native cursor sample was late.
      if (hovering) {
        nearRef.current = true;
        greetedRef.current = true;
        glowReadyRef.current = true;
      }
      const transform = art ? getComputedStyle(art).transform : "none";
      recenterRef.current?.cancel();
      recenterRef.current = null;
      if (art) {
        art.style.removeProperty("--face-x");
        art.style.removeProperty("--face-y");
        art.style.removeProperty("--face-glance");
        const position = transform === "none" ? null : new DOMMatrixReadOnly(transform);
        if (!reduced && position && (position.m41 !== 0 || position.m42 !== 0)) {
          recenterRef.current = art.animate(
            [{ transform }, { transform: "none" }],
            { duration: HOVER_RECENTER_MS, easing: "ease-out" },
          );
        }
      }
      if (!isNative) {
        return subscribeFaceInput((pointer) => { lastPointerRef.current = pointer; }, () => {});
      }
      return;
    }

    let timer = 0;
    let waveTimer = 0;
    let glowTimer = 0;
    let frame = 0;
    let lastMove = performance.now();
    const nextBlinkAt = (now: number) => now + 3_000 + Math.random() * 4_000;
    let blinkAt = nextBlinkAt(lastMove);
    let reaction: Reaction = { pose: "idle", until: Infinity };
    let coverage: FaceCoverage | undefined;
    let lastPointer = isNative ? undefined : lastPointerRef.current;
    let toastFollowsPointer = false;
    let near = nearRef.current;
    let sampled = false;
    let direction = 0;
    let reversals = 0;
    let strokeAt = 0;
    let lastPet = -Infinity;
    let targetX = 0;
    let targetY = 0;
    const transform = getComputedStyle(art).transform;
    const position = transform === "none" || reduced ? null : new DOMMatrixReadOnly(transform);
    recenterRef.current?.cancel();
    recenterRef.current = null;
    art.style.removeProperty("--face-glance");
    let eyeX = position?.m41 ?? 0;
    let eyeY = position?.m42 ?? 0;
    let velocityX = 0;
    let velocityY = 0;
    let frameAt = 0;
    let lastGlance = 0;
    let limits: FaceRoom = { left: 0, right: 0 };
    let verticalLimit = 0;
    const writePosition = () => {
      art.style.setProperty("--face-x", `${eyeX.toFixed(2)}px`);
      art.style.setProperty("--face-y", `${eyeY.toFixed(2)}px`);
    };
    writePosition();
    const cancelWave = () => {
      window.clearTimeout(waveTimer);
      waveTimer = 0;
    };
    const isOverNotch = ({ x, y }: FacePointer) => {
      const bounds = row.closest("#notch")?.getBoundingClientRect() ?? row.getBoundingClientRect();
      return x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
    };
    const syncGlow = () => {
      if (!near) {
        window.clearTimeout(glowTimer);
        glowTimer = 0;
        glowReadyRef.current = false;
        setGlowNear(false);
      } else if (glowReadyRef.current) {
        setGlowNear(true);
      } else if (!glowTimer) {
        glowTimer = window.setTimeout(() => {
          glowTimer = 0;
          if (!near || !lastPointer || isOverNotch(lastPointer)) return;
          glowReadyRef.current = true;
          setGlowNear(true);
        }, APPROACH_DWELL_MS);
      }
    };

    const updateGaze = (at: number) => {
      frame = 0;
      const dt = Math.max(0.001, Math.min(0.05, (at - (frameAt || at - 16.7)) / 1000));
      frameAt = at;
      const x = stepFaceGaze(eyeX, targetX, velocityX, dt);
      const y = stepFaceGaze(eyeY, targetY, velocityY, dt);
      eyeX = Math.max(-limits.left, Math.min(limits.right, x.position));
      eyeY = Math.max(-verticalLimit, Math.min(verticalLimit, y.position));
      velocityX = eyeX === x.position ? x.velocity : 0;
      velocityY = eyeY === y.position ? y.velocity : 0;
      const settled = Math.abs(targetX - eyeX) < 0.04 && Math.abs(targetY - eyeY) < 0.04 &&
        Math.abs(velocityX) < 1 && Math.abs(velocityY) < 1;
      if (settled) {
        eyeX = targetX;
        eyeY = targetY;
        velocityX = velocityY = frameAt = 0;
      } else {
        frame = window.requestAnimationFrame(updateGaze);
      }
      writePosition();
    };

    const aim = (dx: number, dy: number) => {
      // SVG units map to the smaller viewport axis at compact notch heights.
      const svgScale = Math.min(art.clientWidth / 88, art.clientHeight / 32);
      const expression = art.parentElement?.dataset.pose;
      const hands = expression === "wave" || expression === "cheer" || expression === "peek";
      const halfWidth = svgScale * (hands ? 37 : expression === "pet" ? 33 : 23);
      limits = {
        left: Math.max(0, roomRef.current.left - halfWidth),
        right: Math.max(0, roomRef.current.right - halfWidth),
      };
      const halfHeight = expression === "sleep" ? 16 : 12;
      verticalLimit = Math.max(0, row.clientHeight / 2 - svgScale * halfHeight - 2);
      const next = getFaceGaze(dx, dy, near, limits, verticalLimit, row.clientHeight);
      targetX = reduced ? 0 : next.x;
      targetY = reduced ? 0 : next.y;
      const clampedX = Math.max(-limits.left, Math.min(limits.right, eyeX));
      const clampedY = Math.max(-verticalLimit, Math.min(verticalLimit, eyeY));
      if (eyeX !== clampedX || eyeY !== clampedY) {
        eyeX = clampedX;
        eyeY = clampedY;
        velocityX = velocityY = 0;
        writePosition();
      }
      const glance = reduced ? 0 : next.glance;
      if (glance !== lastGlance) {
        lastGlance = glance;
        art.style.setProperty("--face-glance", glance.toFixed(3));
      }
      if (!frame && (Math.abs(targetX - eyeX) >= 0.04 || Math.abs(targetY - eyeY) >= 0.04)) {
        frame = window.requestAnimationFrame(updateGaze);
      }
    };
    const aimFromPointer = ({ x, y }: FacePointer, moved = false) => {
      const bounds = row.getBoundingClientRect();
      const scale = row.offsetWidth > 0 ? bounds.width / row.offsetWidth : 0;
      if (!scale || !bounds.height) return;
      const dx = (x - bounds.left - bounds.width / 2) / scale;
      const dy = (y - bounds.top - bounds.height / 2) / scale;
      const body = row.closest("#notch")?.getBoundingClientRect() ?? bounds;
      const { width, height } = compactRef.current;
      const bodyX = (x - body.left - body.width / 2) / scale;
      const bodyY = (y - body.top) / scale - height / 2;
      const next = isFaceNear(bodyX, bodyY, width, height, near);
      if (!sampled || next !== near) {
        sampled = true;
        nearRef.current = next;
        setNearPointer(next);
      }
      near = next;
      if (!near) {
        greetedRef.current = false;
        cancelWave();
      }
      syncGlow();
      if (completionToast) {
        toastFollowsPointer = near && (toastFollowsPointer || moved);
      }
      if (!completionToast || toastFollowsPointer) aim(dx, dy);
      else aim(0, 0);
    };

    const show = (next: IdlePose, until = Infinity) => {
      reaction = { pose: next, until };
      setPose(next);
    };
    const tick = () => {
      window.clearTimeout(timer);
      const now = performance.now();
      if (reaction.until <= now) show("idle");
      let next = reaction.until;
      if (reaction.pose === "idle") {
        if (now >= lastMove + SLEEP_AFTER) {
          show("sleep");
        } else if (!reduced && now >= blinkAt) {
          show("blink", now + 106);
          blinkAt = nextBlinkAt(now);
          next = reaction.until;
        } else {
          next = Math.min(lastMove + SLEEP_AFTER, reduced ? Infinity : blinkAt);
        }
      }
      if (Number.isFinite(next)) timer = window.setTimeout(tick, Math.max(1, next - now));
    };
    const offer = (next: IdlePose, duration: number) => {
      const now = performance.now();
      if (duration <= 0) return false;
      if (reaction.until > now && priorities[reaction.pose] > priorities[next]) return false;
      if (reaction.pose === "sleep") lastMove = now;
      show(next, now + duration);
      tick();
      return true;
    };
    const scheduleWave = (delay = APPROACH_DWELL_MS) => {
      if (!idle || !near || greetedRef.current || waveTimer || !lastPointer || lastPointer.pressed) return;
      waveTimer = window.setTimeout(() => {
        waveTimer = 0;
        const pointer = lastPointer;
        if (!near || !pointer || pointer.pressed || greetedRef.current) return;
        if (isOverNotch(pointer) || offer("wave", 760)) {
          greetedRef.current = true;
        } else {
          scheduleWave(Math.max(1, reaction.until - performance.now()));
        }
      }, delay);
    };
    refreshGaze.current = () => {
      if (!lastPointer) return;
      aimFromPointer(lastPointer);
      scheduleWave();
    };
    refreshGaze.current();
    noticeSink.current = (until) => { offer("curious", Math.min(1050, until - Date.now())); };

    const stop = subscribeFaceInput((pointer) => {
      const before = lastPointer;
      lastPointer = pointer;
      lastPointerRef.current = pointer;
      const { x, y, pressed } = pointer;
      const moved = pointer.moved && (!before || before.x !== x || before.y !== y);
      aimFromPointer(pointer, moved);
      if (pressed) cancelWave();
      else scheduleWave();
      if (!idle || !moved) return;

      const now = performance.now();
      lastMove = now;
      if (reaction.pose === "sleep") {
        show("idle");
        blinkAt = nextBlinkAt(now);
        tick();
      }
      if (!near || pressed) {
        cancelWave();
        direction = 0;
        reversals = 0;
        return;
      }
      if (!before) return;
      const step = x - before.x;
      if (Math.abs(step) < 5) return;
      if (now - strokeAt > 400 || Math.hypot(step, y - before.y) > 65) {
        direction = 0;
        reversals = 0;
      }
      if (Math.abs(step) > 65) return;
      if (direction && direction !== Math.sign(step)) reversals++;
      strokeAt = now;
      direction = Math.sign(step);
      if (reversals >= 2 && now - lastPet > 1300) {
        reversals = 0;
        lastPet = now;
        offer("pet", 1080);
      }
    }, (next) => {
      if (idle && coverage !== undefined && coverage !== "maximized" && next === "maximized") {
        offer("peek", 1150);
      }
      coverage = next;
    });
    if (idle) tick();

    return () => {
      noticeSink.current = null;
      refreshGaze.current = null;
      stop();
      window.clearTimeout(timer);
      window.clearTimeout(glowTimer);
      window.cancelAnimationFrame(frame);
      cancelWave();
    };
  }, [completionToast, enabled, hovering, id, idle, reduced, rowRef, suspended, tracking]);
  useLayoutEffect(() => {
    roomRef.current = room;
    compactRef.current = { width: compactWidth, height: compactHeight };
    refreshGaze.current?.();
  }, [compactHeight, compactWidth, room, pose, nearPointer]);

  useLayoutEffect(() => {
    if (!enabled) {
      group.current = undefined;
      pending.current = null;
      return;
    }
    if (bannerId) {
      group.current ??= bannerId;
      pending.current = null;
    } else if (group.current) {
      pending.current = { id: group.current, until: Date.now() + 3000 };
      group.current = undefined;
    }
    const notice = pending.current;
    if (!notice) return;
    if (idle || notice.until <= Date.now()) {
      pending.current = null;
      if (idle) noticeSink.current?.(notice.until);
      return;
    }
    const expiry = window.setTimeout(() => {
      if (pending.current?.id === notice.id) pending.current = null;
    }, Math.max(0, notice.until - Date.now()));
    return () => window.clearTimeout(expiry);
  }, [bannerId, enabled, idle, reduced]);

  const startedAt = toast?.startedAt;
  const until = toast?.until;
  useLayoutEffect(() => {
    if (!tracking || !id || kind === "pomodoro" || !fxCelebrate || reduced ||
      startedAt === undefined || until === undefined) return;
    const delay = startedAt + FACE_CHEER_PEAK_MS - Date.now();
    if (delay < 0) return;
    let frame = 0;
    const timer = window.setTimeout(() => {
      frame = window.requestAnimationFrame(() => {
        const hand = handRef.current;
        if (hand?.isConnected && Date.now() < until && !document.hidden) onBurst(id, hand);
      });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
    };
  }, [fxCelebrate, id, kind, onBurst, reduced, startedAt, tracking, until]);

  return {
    artRef,
    handRef,
    glowNear: tracking && glowNear,
    pose: idle && pose === "idle" && nearPointer ? "focus" as const : pose,
  };
}
