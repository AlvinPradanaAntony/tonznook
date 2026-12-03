import { useEffect, useRef } from "react";
import { DONE_DAY_STORAGE_KEY } from "../demo/demoStore";
import type { DemoTodoItem } from "../demo/fixtures";

const CONFETTI_COLORS = [
  "#ff9f2e",
  "#30d158",
  "#5ac8fa",
  "#ff453a",
  "#bf5af2",
  "#ffd60a",
] as const;

const CONFETTI_COUNT = 60;
const DAY_MS = 86_400_000;

export interface DoneDayEvaluation {
  nextOpenDue: Map<string, number>;
  shouldCelebrate: boolean;
  dayKey: string;
  completedItem?: DemoTodoItem;
}

/**
 * Evaluates Poni's `doneDayCheck` rule:
 * celebrates once per local day when the last active task due today
 * is manually completed.
 */
export function evaluateDoneDay(opts: {
  items: readonly DemoTodoItem[];
  prevOpenDue: Map<string, number> | null;
  enabled: boolean;
  hidden: boolean;
  memorySeenDay: string;
  now?: number;
}): DoneDayEvaluation {
  const { items, prevOpenDue, enabled, hidden, memorySeenDay, now = Date.now() } =
    opts;

  const nextOpenDue = new Map<string, number>();
  for (const item of items) {
    if (!item.done && !item.deletedAt) {
      nextOpenDue.set(item.id, item.due || 0);
    }
  }

  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const dayStart = d.getTime();
  const dayKey = String(dayStart);
  const isToday = (due?: number) =>
    typeof due === "number" && due >= dayStart && due < dayStart + DAY_MS;

  if (!prevOpenDue || !enabled || hidden) {
    return { nextOpenDue, shouldCelebrate: false, dayKey };
  }

  const completedItem = items.find(
    (t) =>
      t.done &&
      !t.deletedAt &&
      isToday(prevOpenDue.get(t.id)) &&
      now - (t.doneAt || 0) < 10_000,
  );
  if (!completedItem) {
    return { nextOpenDue, shouldCelebrate: false, dayKey };
  }

  for (const due of nextOpenDue.values()) {
    if (isToday(due)) {
      return { nextOpenDue, shouldCelebrate: false, dayKey };
    }
  }

  let seenDay = memorySeenDay;
  if (typeof window !== "undefined") {
    try {
      seenDay = window.localStorage.getItem(DONE_DAY_STORAGE_KEY) || seenDay;
    } catch {
      // Ignore storage access errors.
    }
  }
  if (seenDay === dayKey) {
    return { nextOpenDue, shouldCelebrate: false, dayKey };
  }

  return { nextOpenDue, shouldCelebrate: true, dayKey, completedItem };
}

interface DayConfettiProps {
  burstKey: number;
  originX: number;
  originY: number;
  compact?: boolean;
  onComplete: (burstKey: number) => void;
}

export function DayConfetti({
  burstKey,
  originX,
  originY,
  compact = false,
  onComplete,
}: DayConfettiProps) {
  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) {
      onComplete(burstKey);
      return;
    }

    const up = originY > 90;
    const anims: Animation[] = [];
    let longest = 0;

    for (let i = 0; i < CONFETTI_COUNT; i++) {
      const piece = layer.children[i] as HTMLElement | undefined;
      if (!piece) continue;

      const angle = (Math.random() * 2 - 1) * (up ? 2.2 : 1.35);
      const speed = 220 + Math.random() * 320;
      const vx = Math.sin(angle) * speed;
      const vy = Math.cos(angle) * speed;
      const tau = 0.3 + Math.random() * 0.12;
      const fall = 60 + Math.random() * 50;
      const spin = (Math.random() * 2 - 1) * 720;
      const flip = 5 + Math.random() * 6;
      const sway = 3 + Math.random() * 7;
      const dur = compact ? 850 + Math.random() * 330 : 1400 + Math.random() * 700;
      longest = Math.max(longest, dur);

      const frames: Keyframe[] = [];
      for (let k = 0; k <= 14; k++) {
        const t = ((k / 14) * dur) / 1000;
        const slow = tau * (1 - Math.exp(-t / tau));
        const x = originX + vx * slow + Math.sin(t * flip) * sway;
        const y = originY + vy * slow + fall * (t - slow);
        frames.push({
          transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(
            spin * t
          ).toFixed(0)}deg) scaleY(${Math.cos(t * flip).toFixed(2)})`,
          opacity: k > 10 ? (14 - k) / 4 : 1,
        });
      }

      anims.push(piece.animate(frames, { duration: dur, fill: "forwards" }));
    }

    const doneTimer = window.setTimeout(() => {
      onComplete(burstKey);
    }, longest + 60);
    const onPreference = () => {
      if (media.matches) onComplete(burstKey);
    };
    media.addEventListener("change", onPreference);

    return () => {
      media.removeEventListener("change", onPreference);
      window.clearTimeout(doneTimer);
      anims.forEach((a) => a.cancel());
    };
  }, [burstKey, compact, onComplete, originX, originY]);

  return (
    <div ref={layerRef} className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden="true">
      {Array.from({ length: CONFETTI_COUNT }, (_, i) => (
        <i
          key={i}
          className={
            i % 4 === 3
              ? "absolute top-0 left-0 size-[7px] rounded-full opacity-0"
              : "absolute top-0 left-0 h-[10px] w-[6px] rounded-[1.5px] opacity-0"
          }
          style={{ background: CONFETTI_COLORS[i % CONFETTI_COLORS.length] }}
        />
      ))}
    </div>
  );
}
