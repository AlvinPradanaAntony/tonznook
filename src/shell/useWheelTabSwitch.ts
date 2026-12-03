import { useEffect, useRef, type RefObject } from "react";

interface WheelTabSwitchOptions {
  isOpen: boolean;
  capture?: boolean;
  acceptsWheel?: (event: WheelEvent) => boolean;
  onStep: (dir: -1 | 1) => void;
}

/**
 * Maps vertical mouse/trackpad wheel gestures on an element to `-1 | 1`
 * tab-stepping callbacks using a 50px threshold and 150ms step cooldown.
 */
export function useWheelTabSwitch(
  ref: RefObject<HTMLElement | null>,
  { isOpen, capture = false, acceptsWheel, onStep }: WheelTabSwitchOptions,
) {
  const wheelRef = useRef<{ sum: number; until: number }>({ sum: 0, until: 0 });
  const isOpenRef = useRef(isOpen);
  const onStepRef = useRef(onStep);
  const acceptsWheelRef = useRef(acceptsWheel);

  isOpenRef.current = isOpen;
  onStepRef.current = onStep;
  acceptsWheelRef.current = acceptsWheel;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      if (!isOpenRef.current || acceptsWheelRef.current?.(e) === false) {
        wheelRef.current.sum = 0;
        return;
      }
      e.preventDefault();
      if (capture) e.stopPropagation();
      const px =
        e.deltaMode === 1
          ? e.deltaY * 30
          : e.deltaMode === 2
            ? e.deltaY * 400
            : e.deltaY;
      const nowMs = e.timeStamp || performance.now();
      const w = wheelRef.current;
      if (nowMs < w.until) {
        if (Math.abs(px) < 50) w.until = nowMs + 150;
        w.sum = 0;
        return;
      }
      if (w.sum && Math.sign(px) !== Math.sign(w.sum)) {
        w.sum = 0;
      }
      w.sum += px;
      if (Math.abs(w.sum) < 50) return;
      const dir: -1 | 1 = w.sum > 0 ? 1 : -1;
      w.sum = 0;
      w.until = nowMs + 150;
      onStepRef.current(dir);
    };

    el.addEventListener("wheel", onWheel, { passive: false, capture });
    return () => el.removeEventListener("wheel", onWheel, capture);
  }, [capture, ref]);
}
