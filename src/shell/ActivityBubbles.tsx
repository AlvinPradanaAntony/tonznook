import { useLayoutEffect, useState, type ReactNode, type Ref, type RefObject } from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { Inbox, Pause, Play } from "lucide-react";
import { demoActions, getDemoSnapshot, type PomoSubView } from "../demo/demoStore";
import type { DemoState } from "../demo/fixtures";
import type { HitRect } from "../platform/windowBridge";
import { ACTIVITY_EDGE, ACTIVITY_GAP, computeActivityComposition, type NotchLayout } from "./geometry";

const CAPSULE_SURFACE: Record<string, string> = {
  "look-glass":
    'before:content-[""] before:absolute before:inset-0 before:-z-1 before:rounded-[inherit] before:pointer-events-none before:bg-linear-to-b before:from-white/6 before:to-transparent before:to-55%',
  "look-blur":
    'backdrop-blur-[18px] backdrop-saturate-135 before:content-[""] before:absolute before:inset-0 before:-z-1 before:rounded-[inherit] before:pointer-events-none before:bg-linear-to-b before:from-white/6 before:to-transparent before:to-55%',
  "look-clear":
    'before:content-[""] before:absolute before:inset-0 before:-z-1 before:rounded-[inherit] before:pointer-events-none before:bg-linear-to-b before:from-white/10 before:to-white/2 before:to-60%',
};

interface SessionOwner {
  kind: PomoSubView;
  id: string;
}

const SESSION_PRIORITY: readonly PomoSubView[] = ["timer", "pomodoro", "stopwatch"];
const PHASE_LABEL = {
  work: "Fokus",
  short: "Istirahat Pendek",
  long: "Istirahat Panjang",
};

function sessionId(data: DemoState, kind: PomoSubView): string | null {
  switch (kind) {
    case "timer":
      return data.timer.active ? data.timer.sessionId : null;
    case "pomodoro":
      return data.pomo.sessionState === "idle" ? null : data.pomo.sessionId;
    case "stopwatch":
      return data.stopwatch.sessionId;
  }
}

function selectOwner(data: DemoState): SessionOwner | null {
  for (const kind of SESSION_PRIORITY) {
    const id = sessionId(data, kind);
    if (id !== null) return { kind, id };
  }
  return null;
}

export function useActivitySession(data: DemoState) {
  const [owner, setOwner] = useState(() => selectOwner(data));
  const current = owner && sessionId(data, owner.kind) === owner.id
    ? owner
    : selectOwner(data);

  useLayoutEffect(() => {
    if (owner !== current) setOwner(current);
  }, [current, owner]);
  return current;
}

interface ActivityBubblesProps {
  activityRef: Ref<HTMLDivElement>;
  data: DemoState;
  owner: SessionOwner | null;
  shelfCount: number;
  themeClass: string;
  interactive: boolean;
  reducedMotion: boolean;
  onOpenShelf: () => void;
  onHoverEnter: () => void;
  onHoverLeave: () => void;
}

export function ActivityBubbles({
  activityRef,
  data,
  owner,
  shelfCount,
  themeClass,
  interactive,
  reducedMotion,
  onOpenShelf,
  onHoverEnter,
  onHoverLeave,
}: ActivityBubblesProps) {
  const hoverProps = { onMouseEnter: onHoverEnter, onMouseLeave: onHoverLeave, reducedMotion, themeClass };

  return (
    <div
      ref={activityRef}
      className={`notch-activities absolute inset-0 z-11 pointer-events-none select-none transition-opacity duration-140 motion-reduce:transition-none ${themeClass}`}
      inert={!interactive}
    >
      <AnimatePresence>
        {shelfCount > 0 && (
          <ActivityCapsule key="shelf" side="left" {...hoverProps}>
            <ActivityButton label={`Buka Shelf (${shelfCount} item)`} onClick={onOpenShelf}>
              <Inbox className="size-4 shrink-0" aria-hidden="true" />
              {shelfCount}
            </ActivityButton>
          </ActivityCapsule>
        )}
        {owner && (
          <ActivityCapsule key="session" side="right" {...hoverProps}>
            <SessionBubble key={`${owner.kind}:${owner.id}`} data={data} owner={owner} />
          </ActivityCapsule>
        )}
      </AnimatePresence>
    </div>
  );
}

function ActivityCapsule({ side, children, onMouseEnter, onMouseLeave, reducedMotion, themeClass }: {
  side: "left" | "right";
  children: ReactNode;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  reducedMotion: boolean;
  themeClass: string;
}) {
  const present = useIsPresent();
  return (
    <motion.div
      className={`notch-activity group invisible absolute flex w-max items-center isolate rounded-(--activity-radius,16px) bg-(--bg) ${CAPSULE_SURFACE[themeClass] ?? ""}`}
      data-side={side}
      data-exiting={!present || undefined}
      inert={!present}
      style={{ transformOrigin: side === "left" ? "right center" : "left center" }}
      initial={reducedMotion ? false : { opacity: 0.2, scaleX: 0.66, x: side === "left" ? ACTIVITY_GAP : -ACTIVITY_GAP }}
      animate={{ opacity: 1, scaleX: 1, x: 0 }}
      exit={{ opacity: 0, scaleX: reducedMotion ? 1 : 0.72, x: reducedMotion ? 0 : side === "left" ? 12 : -12 }}
      transition={{ duration: reducedMotion ? 0 : 0.18 }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {children}
    </motion.div>
  );
}

function ActivityButton({ label, onClick, children }: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="pointer-events-auto inline-flex h-full min-w-[36px] items-center justify-center gap-1.5 rounded-[inherit] border-0 px-[11px] text-notch-xs font-semibold whitespace-nowrap text-notch-text tabular-nums transition-colors duration-150 group-data-exiting:pointer-events-none hover:bg-notch-faint focus-visible:bg-notch-faint focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-notch-accent motion-reduce:transition-none"
      aria-label={label}
      onPointerDown={(event) => event.stopPropagation()}
      onDragStart={(event) => event.preventDefault()}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}

function SessionBubble({ data, owner }: { data: DemoState; owner: SessionOwner }) {
  const invokeIfCurrent = (action: () => void) => () => {
    if (sessionId(getDemoSnapshot().data, owner.kind) === owner.id) action();
  };
  const { pomo, timer, stopwatch } = data;
  const isPomo = owner.kind === "pomodoro";
  const isTimer = owner.kind === "timer";
  const label = isPomo ? PHASE_LABEL[pomo.phase] : isTimer ? "Timer" : "Stopwatch";
  const target = isPomo ? `Pomodoro · ${label}` : label;
  const running = isPomo ? pomo.running : isTimer ? timer.running : stopwatch.running;
  const toggle = isPomo ? demoActions.togglePomo : isTimer ? demoActions.toggleTimer : demoActions.toggleStopwatch;
  const toggleLabel = running ? "Jeda" : isPomo && pomo.sessionState === "waiting" ? "Mulai" : "Lanjutkan";
  const PlayPause = running ? Pause : Play;

  return (
    <ActivityButton label={`${toggleLabel} ${target}`} onClick={invokeIfCurrent(toggle)}>
      <PlayPause className="size-4 shrink-0" aria-hidden="true" />
    </ActivityButton>
  );
}

export type ActivityComposition = ReturnType<typeof computeActivityComposition>;

export function useActivityRects(
  stageRef: RefObject<HTMLDivElement | null>,
  notchRef: RefObject<HTMLDivElement | null>,
  activityRef: RefObject<HTMLDivElement | null>,
  contentKey: string | null,
  layout: NotchLayout,
  minimumWidth: number,
  compact: boolean,
  measureMain: boolean,
  interactive: boolean,
  desktopCenter: number | null,
  setComposition: (composition: ActivityComposition) => void,
  syncRects: (rects: HitRect[], main?: HitRect) => void,
) {
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const notch = notchRef.current;
    const activity = activityRef.current;
    if (!measureMain || !stage || !notch) {
      syncRects([]);
      return;
    }

    const ears = Array.from(notch.querySelectorAll<HTMLElement>(":scope > .ear"));
    const groups = compact
      ? Array.from(activity?.querySelectorAll<HTMLElement>(".notch-activity:not([data-exiting])") ?? [])
      : [];
    const anchors = [notch, ...ears, ...groups];
    const capsuleWidth = (side: "left" | "right") => {
      const group = groups.find((element) => element.dataset.side === side);
      return group ? parseFloat(getComputedStyle(group).width) : 0;
    };
    const measure = () => {
      const stageBox = stage.getBoundingClientRect();
      const body = notch.getBoundingClientRect();
      const composition = compact ? computeActivityComposition(
        stageBox.width, layout.w, minimumWidth, layout.ear,
        capsuleWidth("left"), capsuleWidth("right"),
        desktopCenter === null ? stageBox.width / 2 : desktopCenter - stageBox.left,
      ) : null;
      if (composition) setComposition(composition);
      const surface = groups.length ? getComputedStyle(notch) : null;
      const earBoxes = ears.map((ear) => ear.getBoundingClientRect()).filter((box) => box.width > 0);
      const left = Math.min(body.left, ...earBoxes.map((box) => box.left));
      const right = Math.max(body.right, ...earBoxes.map((box) => box.right));
      const rects: HitRect[] = [];

      for (const group of groups) {
        const w = parseFloat(getComputedStyle(group).width);
        const h = body.height;
        const isLeft = group.dataset.side === "left";
        const x = isLeft ? left - ACTIVITY_GAP - w : right + ACTIVITY_GAP;
        const y = body.top;
        const fits = (isLeft ? composition?.left : composition?.right) &&
          x >= stageBox.left + ACTIVITY_EDGE && x + w <= stageBox.right - ACTIVITY_EDGE &&
          y >= stageBox.top && y + h <= stageBox.bottom;
        group.inert = !fits || !interactive;
        group.style.visibility = fits ? "visible" : "hidden";
        if (!fits) continue;
        group.style.left = `${x - stageBox.left}px`;
        group.style.top = `${y - stageBox.top}px`;
        group.style.height = `${h}px`;
        group.style.boxShadow = surface?.boxShadow ?? "";
        for (const button of Array.from(group.querySelectorAll("button"))) {
          if (!interactive) continue;
          const { x, y, width, height } = button.getBoundingClientRect();
          rects.push({ x, y, w: width, h: height });
        }
      }
      syncRects(rects, interactive
        ? { x: body.x, y: body.y, w: body.width, h: body.height }
        : { x: 0, y: 0, w: 0, h: 0 });
    };

    let frame = 0;
    const follow = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        measure();
        if (anchors.some((el) => el.getAnimations().some((animation) => animation.playState === "running"))) {
          follow();
        }
      });
    };
    const onAnimationChange = (event: Event) => {
      if (anchors.includes(event.target as HTMLElement)) follow();
    };
    const animationEvents = ["transitionrun", "transitionend", "transitioncancel", "animationstart", "animationend", "animationcancel"];
    const observer = new ResizeObserver(measure);
    const watchResolution = () => window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    let resolution = watchResolution();
    const onScaleChange = () => {
      resolution.removeEventListener("change", onScaleChange);
      resolution = watchResolution();
      resolution.addEventListener("change", onScaleChange);
      measure();
    };
    for (const element of [stage, ...anchors]) observer.observe(element);
    for (const event of animationEvents) stage.addEventListener(event, onAnimationChange);
    resolution.addEventListener("change", onScaleChange);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    measure();
    follow();

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
      for (const event of animationEvents) stage.removeEventListener(event, onAnimationChange);
      resolution.removeEventListener("change", onScaleChange);
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [activityRef, compact, contentKey, desktopCenter, interactive, layout, measureMain, minimumWidth, notchRef, setComposition, stageRef, syncRects]);
}
