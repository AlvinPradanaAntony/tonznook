import { useMemo, type CSSProperties, type RefObject } from "react";
import type { CompletionReaction } from "../demo/demoStore";
import type { IdlePose } from "./useFaceReaction";

export const FACE_WIDTH = 88;
export const COMPACT_FACE_WIDTH = 64;
export const FACE_CHEER_PEAK_MS = 306;

const OPEN_EYE = "M0-5.8C2.1-5.8 3.5-3.6 3.5 0S2.1 5.8 0 5.8-3.5 3.6-3.5 0-2.1-5.8 0-5.8Z";
const FOCUS_LEFT = "M-3.5-5.1 3.5-3V1.4a3.5 3.5 0 1 1-7 0Z";
const FOCUS_RIGHT = "M-3.5-3 3.5-5.1v6.5a3.5 3.5 0 1 1-7 0Z";
const HAPPY_EYE = "M-6 2Q0-8 6 2Q0-2-6 2Z";
const SLEEP_EYE = "M-6-1Q0 2 6-1Q0 6-6-1Z";
const BLINK_EYE = "M-4-0.7Q0 0.7 4-0.7Q0 2.8-4-0.7Z";

export interface FaceToast {
  reaction: CompletionReaction;
  title: string;
  startedAt: number;
  until: number;
}

export function Face({
  artRef,
  handRef,
  pose,
  toast,
  glow,
  compact,
}: {
  artRef: RefObject<SVGSVGElement | null>;
  handRef: RefObject<SVGRectElement | null>;
  pose: IdlePose;
  toast: FaceToast | null;
  glow: boolean;
  compact: boolean;
}) {
  const kind = toast?.reaction.kind;
  const expression = kind === "pomodoro" ? "phase" : kind ? "cheer" : pose;
  const happy = expression === "cheer" || expression === "pet";
  const focused = expression === "focus" || expression === "wave";
  const tracksShape = focused || expression === "idle";
  const eye = happy ? HAPPY_EYE
    : expression === "sleep" ? SLEEP_EYE
    : expression === "blink" ? BLINK_EYE : OPEN_EYE;
  const mouth = happy ? "M38.5 23.2Q44 26.8 49.5 23.2Q44 30.4 38.5 23.2Z"
    : expression === "curious" ? "M42.5 25a1.5 1.7 0 1 0 3 0a1.5 1.7 0 1 0-3 0"
    : null;
  const startedAt = toast?.startedAt;
  const delay = useMemo(
    () => startedAt === undefined ? "0ms" : `${-Math.max(0, Date.now() - startedAt)}ms`,
    [startedAt],
  );

  const glowFilter = glow ? "notch-face-glow" : "";
  const eyeBase =
    "compact-face-eye fill-current [transform-box:fill-box] origin-center transition-transform duration-95 ease-out motion-reduce:animate-none! motion-reduce:transition-none!";
  const handBase =
    "compact-face-hand fill-current opacity-0 [transform-box:fill-box] origin-bottom motion-reduce:animate-none! motion-reduce:transition-none!";

  return (
    <div
      className="compact-face pointer-events-none absolute inset-0 grid place-items-center text-notch-text"
      aria-hidden="true"
      style={{ "--face-delay": delay, "--face-width": `${compact ? COMPACT_FACE_WIDTH : FACE_WIDTH}px` } as CSSProperties}
    >
      <svg
        ref={artRef}
        className="compact-face-art block h-full max-h-[36px] w-(--face-width) overflow-visible translate-x-(--face-x,0px) translate-y-(--face-y,0px)"
        viewBox="0 0 88 32"
        data-tracks-shape={tracksShape}
      >
        <g transform="translate(32 15.7)">
          <path
            className={`${eyeBase} compact-face-eye-left ${glowFilter} ${
              expression === "peek" ? "animate-[compact-face-peek_420ms_ease-out_both]" : ""
            }`}
            d={focused ? FOCUS_LEFT : eye}
          />
        </g>
        <g transform="translate(56 15.7)">
          <path
            className={`${eyeBase} compact-face-eye-right ${glowFilter} ${
              expression === "curious" ? "scale-x-115 scale-y-120" : ""
            } ${
              expression === "peek"
                ? "animate-[compact-face-peek_420ms_ease-out_145ms_both] motion-reduce:scale-x-124! motion-reduce:scale-y-32!"
                : ""
            }`}
            d={focused ? FOCUS_RIGHT : eye}
          />
        </g>
        {mouth && <path className={`fill-current ${glowFilter}`} d={mouth} />}
        <rect
          className={`${handBase} [--face-lift-tilt:-15deg] ${
            expression === "peek" ? "opacity-90 translate-y-[-9px] -rotate-21" : ""
          } ${
            expression === "cheer"
              ? "animate-[compact-face-cheer_1020ms_var(--face-delay)_both] motion-reduce:opacity-100 motion-reduce:translate-y-[-12px] motion-reduce:rotate-(--face-lift-tilt)"
              : ""
          }`}
          x="13"
          y="24"
          width="7"
          height="12"
          rx="3.5"
        />
        <rect
          ref={handRef}
          className={`${handBase} [--face-lift-tilt:15deg] ${
            expression === "wave"
              ? "animate-[compact-face-wave_760ms_both] motion-reduce:opacity-100 motion-reduce:translate-y-[-12px] motion-reduce:rotate-(--face-lift-tilt)"
              : ""
          } ${
            expression === "cheer"
              ? "animate-[compact-face-cheer_1020ms_var(--face-delay)_both] motion-reduce:opacity-100 motion-reduce:translate-y-[-12px] motion-reduce:rotate-(--face-lift-tilt)"
              : ""
          }`}
          x="68"
          y="24"
          width="7"
          height="12"
          rx="3.5"
        />
        {expression === "curious" && (
          <path className="fill-none stroke-[#8ddce8] stroke-[1.45] [stroke-linecap:round] [stroke-linejoin:round]" d="M40 8h8m-6 0V5a2 2 0 0 1 4 0v3m-3 2h2" />
        )}
        {expression === "phase" && (
          toast?.reaction.kind === "pomodoro" && toast.reaction.phase === "work"
            ? <path className="fill-none stroke-[#8ddce8] stroke-[1.45] [stroke-linecap:round] [stroke-linejoin:round]" d="m45 3-4 5h3l-1 4 4-6h-3z" />
            : <path className="fill-none stroke-[#8ddce8] stroke-[1.45] [stroke-linecap:round] [stroke-linejoin:round]" d="M41 4v3a3 3 0 0 0 6 0V4zm6 1h2v2h-2" />
        )}
        {expression === "sleep" && (
          <text
            className="compact-face-ornament text-[8px] font-bold fill-[#a8cafa] [animation-iteration-count:1] [animation-fill-mode:both] animate-[compact-face-zzz_3s_ease-in-out_infinite] motion-reduce:animate-none!"
            x="49"
            y="8"
          >
            Zz
          </text>
        )}
        {expression === "pet" && (
          <text
            className="compact-face-ornament text-[8px] font-bold fill-[#ff80a1] [animation-iteration-count:1] [animation-fill-mode:both] anim-heart motion-reduce:animate-none!"
            x="17"
            y="18"
          >
            ♥
          </text>
        )}
      </svg>
    </div>
  );
}
