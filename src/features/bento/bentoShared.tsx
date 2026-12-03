import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Music } from "../../ui/icons";

const CARD_TONES = {
  default:
    "bg-[linear-gradient(155deg,rgba(var(--notch-fg),0.085),rgba(var(--notch-fg),0.025))] border-notch-fg/10 shadow-[inset_0_1px_0_rgba(var(--notch-fg),0.07)]",
  active:
    "bg-[linear-gradient(155deg,color-mix(in_srgb,var(--notch-blue)_36%,transparent),color-mix(in_srgb,var(--notch-blue)_12%,transparent))] border-notch-blue/50 shadow-[inset_0_1px_0_rgba(var(--notch-fg),0.12),0_0_14px_color-mix(in_srgb,var(--notch-blue)_16%,transparent)]",
  danger:
    "bg-[linear-gradient(155deg,color-mix(in_srgb,var(--notch-red)_24%,transparent),color-mix(in_srgb,var(--notch-red)_8%,transparent))] border-notch-red/40 shadow-[inset_0_1px_0_rgba(var(--notch-fg),0.08)]",
} as const;

export function BentoCard({
  className = "",
  children,
  onClick,
  title,
  style,
  tone = "default",
}: {
  className?: string;
  children: ReactNode;
  onClick?: () => void;
  title?: string;
  style?: React.CSSProperties;
  tone?: keyof typeof CARD_TONES;
}) {
  return (
    <div
      onClick={onClick}
      title={title}
      style={style}
      className={`rounded-notch-bento bg-notch-card border min-w-0 relative overflow-hidden ${CARD_TONES[tone]} ${
        onClick
          ? "cursor-pointer hover:brightness-125 active:scale-[0.985] transition-[filter,transform]"
          : ""
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function BentoSlider({
  icon,
  value,
  min = 0,
  max = 100,
  onChange,
  onIconClick,
  iconTitle,
  muted = false,
  accentColor = "var(--notch-blue)",
}: {
  icon: ReactNode;
  value: number;
  min?: number;
  max?: number;
  onChange: (val: number) => void;
  onIconClick?: () => void;
  iconTitle?: string;
  muted?: boolean;
  accentColor?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const pct = Math.max(
    0,
    Math.min(100, (((muted ? min : value) - min) / Math.max(1, max - min)) * 100),
  );

  const previewClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const frac = Math.max(
      0,
      Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)),
    );
    const nextPct = frac * 100;
    if (fillRef.current) fillRef.current.style.width = `${nextPct}%`;
    if (thumbRef.current) thumbRef.current.style.left = `${nextPct}%`;
    const next = Math.round(min + frac * (max - min));
    onChange(next);
  };

  return (
    <div className="flex items-center gap-2.5 h-[28px] select-none">
      {onIconClick ? (
        <button
          type="button"
          onClick={onIconClick}
          title={iconTitle}
          className={`size-6 rounded-notch-control grid place-items-center flex-none transition-colors ${
            muted
              ? "text-notch-red bg-notch-red/15"
              : "text-notch-dim hover:text-notch-text hover:bg-notch-faint"
          }`}
        >
          {icon}
        </button>
      ) : (
        <span className="size-6 grid place-items-center flex-none text-notch-dim">
          {icon}
        </span>
      )}

      <div
        ref={trackRef}
        role="slider"
        aria-label={iconTitle ?? "Slider"}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={muted ? min : value}
        tabIndex={0}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          previewClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          e.stopPropagation();
          previewClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          if (!dragging) return;
          e.stopPropagation();
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          setDragging(false);
        }}
        onPointerCancel={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          setDragging(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") onChange(Math.max(min, value - 2));
          if (e.key === "ArrowRight") onChange(Math.min(max, value + 2));
        }}
        className="relative flex-1 h-5 flex items-center cursor-pointer group touch-none"
      >
        <div className="w-full h-[6px] rounded-full bg-notch-fg/15 overflow-hidden">
          <div
            ref={fillRef}
            className="h-full rounded-full"
            style={{
              width: `${pct}%`,
              backgroundColor: accentColor,
            }}
          />
        </div>
        <div
          ref={thumbRef}
          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 size-[14px] rounded-full bg-white pointer-events-none transition-transform duration-100 ${
            dragging ? "scale-115" : "group-hover:scale-110"
          }`}
          style={{
            left: `${pct}%`,
            boxShadow: `0 1px 5px rgba(0,0,0,0.5), 0 0 0 3px color-mix(in srgb, ${accentColor} 30%, transparent)`,
          }}
        />
      </div>

      <span className="w-9 text-right text-notch-xs font-medium tabular-nums text-notch-dim flex-none">
        {muted ? "Mute" : `${value}%`}
      </span>
    </div>
  );
}

/**
 * Interactive mini seek bar for the Overview Mini Media Card.
 * Synchronously locks both the fill bar width and thumb left position
 * in the exact same pointer event via direct DOM refs — zero lag or separation.
 */
export function BentoMiniSeekBar({
  progressPct,
  accentColor = "var(--notch-blue)",
  onSeekFrac,
  onPrepareSeek,
}: {
  progressPct: number;
  accentColor?: string;
  onSeekFrac?: (frac: number) => void;
  onPrepareSeek?: () => void;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const [dragging, setDragging] = useState(false);
  const [dragPct, setDragPct] = useState<number | null>(null);

  const clamped = Math.max(
    0,
    Math.min(100, dragging && dragPct !== null ? dragPct : progressPct),
  );

  const previewClientX = (clientX: number) => {
    const el = barRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const frac = Math.max(
      0,
      Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)),
    );
    const nextPct = frac * 100;
    // Update both fill width and thumb left synchronously in the same frame
    if (fillRef.current) fillRef.current.style.width = `${nextPct}%`;
    if (thumbRef.current) thumbRef.current.style.left = `${nextPct}%`;
    setDragPct(nextPct);
    return frac;
  };

  return (
    <div
      ref={barRef}
      role="slider"
      aria-label="Track progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-disabled={!onSeekFrac}
      tabIndex={onSeekFrac ? 0 : -1}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        if (e.button !== 0 || !onSeekFrac) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        onPrepareSeek?.();
        previewClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        e.stopPropagation();
        previewClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (!dragging) return;
        e.stopPropagation();
        const fraction = previewClientX(e.clientX);
        if (fraction !== undefined) onSeekFrac?.(fraction);
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        setDragging(false);
        setDragPct(null);
      }}
      onPointerCancel={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        setDragging(false);
        setDragPct(null);
      }}
      onLostPointerCapture={() => {
        setDragging(false);
        setDragPct(null);
      }}
      onKeyDown={(e) => {
        if (!onSeekFrac) return;
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          e.stopPropagation();
          onSeekFrac(Math.max(0, clamped / 100 - 0.05));
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          e.stopPropagation();
          onSeekFrac(Math.min(1, clamped / 100 + 0.05));
        }
      }}
      className="relative w-full h-4 -my-1 flex items-center cursor-pointer group/seek select-none touch-none"
    >
      <div
        className={`w-full rounded-full bg-notch-fg/15 overflow-hidden transition-[height] duration-150 ${
          dragging ? "h-[5px]" : "h-[3.5px] group-hover/seek:h-[5px]"
        }`}
      >
        <div
          ref={fillRef}
          className="h-full rounded-full"
          style={{
            width: `${clamped}%`,
            backgroundColor: accentColor,
          }}
        />
      </div>
      <span
        ref={thumbRef}
        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 size-[11px] rounded-full bg-white pointer-events-none transition-[opacity,transform] duration-100 ${
          dragging
            ? "opacity-100 scale-110"
            : "opacity-0 scale-75 group-hover/seek:opacity-100 group-hover/seek:scale-100"
        }`}
        style={{
          left: `${clamped}%`,
          boxShadow: `0 1px 4px rgba(0,0,0,0.45), 0 0 0 2.5px color-mix(in srgb, ${accentColor} 38%, transparent)`,
        }}
      />
    </div>
  );
}

const WAVE_AMP = 3.2;
const WAVE_LEN = 26; // px per wavelength
const WAVE_FREQ = (Math.PI * 2) / WAVE_LEN;
const WAVE_SPEED = 4.2; // rad/s
const WAVE_MID = 10;

/**
 * Progress bar that is a plain straight line while paused and morphs
 * smoothly into a travelling sine wave while playing (and back again).
 * Supports real-time pointer-capture scrubbing so dragging immediately
 * moves the playhead, wave end, and track position without waiting for mouseup.
 */
export function WavyProgressBar({
  progressPct,
  playing,
  accentColor = "var(--accent)",
  onSeekFrac,
  onPrepareSeek,
}: {
  progressPct: number;
  playing: boolean;
  accentColor?: string;
  onSeekFrac?: (frac: number) => void;
  onPrepareSeek?: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const restLineRef = useRef<SVGLineElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(280);
  const [dragging, setDragging] = useState(false);
  const [dragPct, setDragPct] = useState<number | null>(null);

  const clamped = Math.max(
    0,
    Math.min(100, dragging && dragPct !== null ? dragPct : progressPct),
  );

  const ampRef = useRef(0);
  const phaseRef = useRef(0);
  const pctRef = useRef(clamped);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(40, el.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const draw = useCallback(() => {
    const el = pathRef.current;
    if (!el) return;
    const pct = pctRef.current;
    const end = (pct / 100) * width;
    const amp = ampRef.current;
    if (restLineRef.current) {
      restLineRef.current.setAttribute("x1", end.toFixed(1));
    }
    if (thumbRef.current) {
      thumbRef.current.style.left = `${pct}%`;
    }
    if (end <= 0.5) {
      el.setAttribute("d", `M0,${WAVE_MID}`);
      return;
    }
    if (amp < 0.05) {
      el.setAttribute("d", `M0,${WAVE_MID} L${end.toFixed(1)},${WAVE_MID}`);
      return;
    }
    const phase = phaseRef.current;
    let d = "";
    for (let x = 0; x < end; x += 2) {
      // Taper both ends gently so the wave meets the left cap and playhead cleanly.
      const envLeft = Math.min(1, x / 8);
      const envRight = Math.min(1, (end - x) / 10);
      const env = envLeft * envRight;
      const y = WAVE_MID + Math.sin(x * WAVE_FREQ - phase) * amp * env;
      d += `${x === 0 ? "M" : "L"}${x},${y.toFixed(2)} `;
    }
    d += `L${end.toFixed(1)},${WAVE_MID}`;
    el.setAttribute("d", d);
  }, [width]);

  useLayoutEffect(() => {
    pctRef.current = clamped;
    draw();
  }, [clamped, draw]);

  useEffect(() => {
    const target = playing ? WAVE_AMP : 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const amp =
        ampRef.current + (target - ampRef.current) * (1 - Math.exp(-dt * 8));
      ampRef.current = Math.abs(target - amp) < 0.02 ? target : amp;
      if (!reduce) phaseRef.current += dt * WAVE_SPEED;
      draw();
      if (target > 0 || ampRef.current > 0) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, draw]);

  const previewClientX = (clientX: number) => {
    const el = wrapRef.current;
    if (!el || !onSeekFrac) return;
    const rect = el.getBoundingClientRect();
    const frac = Math.max(
      0,
      Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)),
    );
    const nextPct = frac * 100;
    pctRef.current = nextPct;
    setDragPct(nextPct);
    draw();
    return frac;
  };

  return (
    <div
      ref={wrapRef}
      role="slider"
      aria-label="Track progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-disabled={!onSeekFrac}
      tabIndex={onSeekFrac ? 0 : -1}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        if (e.button !== 0 || !onSeekFrac) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        onPrepareSeek?.();
        previewClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        e.stopPropagation();
        previewClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (!dragging) return;
        e.stopPropagation();
        const fraction = previewClientX(e.clientX);
        if (fraction !== undefined) onSeekFrac?.(fraction);
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        setDragging(false);
        setDragPct(null);
      }}
      onPointerCancel={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        setDragging(false);
        setDragPct(null);
      }}
      onLostPointerCapture={() => {
        setDragging(false);
        setDragPct(null);
      }}
      onKeyDown={(e) => {
        if (!onSeekFrac || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        e.preventDefault();
        e.stopPropagation();
        const delta = e.key === "ArrowLeft" ? -0.05 : 0.05;
        onSeekFrac(Math.max(0, Math.min(1, clamped / 100 + delta)));
      }}
      className="relative w-full h-[22px] flex items-center cursor-pointer group select-none touch-none"
    >
      <svg
        viewBox={`0 0 ${width} 20`}
        className="absolute left-0 top-px w-full h-[20px] overflow-visible pointer-events-none"
      >
        <line
          ref={restLineRef}
          x1={(clamped / 100) * width}
          y1={WAVE_MID}
          x2={width}
          y2={WAVE_MID}
          stroke="rgba(var(--notch-fg), 0.22)"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          ref={pathRef}
          fill="none"
          stroke={accentColor}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        ref={thumbRef}
        className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-sm pointer-events-none transition-[transform,width,height] duration-100 ${
          dragging
            ? "w-[5px] h-[17px] scale-y-110"
            : "w-[3.5px] h-[14px] group-hover:scale-y-120"
        }`}
        style={{
          left: `${clamped}%`,
          backgroundColor: accentColor,
          boxShadow: dragging
            ? `0 0 0 3px color-mix(in srgb, ${accentColor} 32%, transparent)`
            : undefined,
        }}
      />
    </div>
  );
}

/**
 * Circular vinyl-record cover: grooved disc, album art as the centre label,
 * spins while `playing` (paused in place otherwise). The light sheen stays
 * fixed so it reads as a reflection rather than part of the rotating disc.
 */
export function VinylRecord({
  artwork,
  alt,
  active,
  playing,
  size,
  labelInset = 17,
  onClick,
  disabled = false,
}: {
  artwork: string;
  alt: string;
  active: boolean;
  playing: boolean;
  size: number;
  labelInset?: number;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title="Play / Pause"
      aria-label="Play / Pause"
      style={{ width: size, height: size }}
      className="relative flex-none rounded-full shadow-[0_10px_26px_rgba(0,0,0,0.55)] cursor-pointer active:scale-[0.98] transition-transform"
    >
      <span
        className={`animate-vinyl-spin motion-reduce:[animation-play-state:paused]! absolute inset-0 rounded-full border border-[rgba(255,255,255,0.08)] ${
          playing ? "[animation-play-state:running]" : "[animation-play-state:paused]"
        }`}
        style={{
          background:
            "radial-gradient(circle, transparent 62%, rgba(255,255,255,0.06) 63%, transparent 65%), repeating-radial-gradient(circle at center, #0b0b0e 0 1.4px, #18181d 1.4px 2.8px)",
        }}
      >
        <span
          className="absolute rounded-full overflow-hidden grid place-items-center bg-notch-fg/10 ring-2 ring-black/70"
          style={{ inset: `${labelInset}%` }}
        >
          {active ? (
            <img
              src={artwork}
              alt={alt}
              draggable={false}
              className="size-full object-cover"
            />
          ) : (
            <Music className="size-1/3 text-notch-dim" />
          )}
        </span>
        <span
          className="absolute rounded-full bg-[#0b0b0e] border border-white/15"
          style={{ inset: "47%" }}
        />
      </span>
      <span
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          background:
            "conic-gradient(from 25deg, transparent 0 7%, rgba(255,255,255,0.13) 13%, transparent 21% 57%, rgba(255,255,255,0.09) 63%, transparent 71%)",
        }}
      />
    </button>
  );
}

/**
 * Album cover sleeve with the existing `VinylRecord` peeking out from the
 * right side and spinning while `playing`. Used on the Overview Mini Media Card
 * so it shares the exact same vinyl disc component as the full Media page.
 */
export function VinylSleeveCover({
  artwork,
  alt,
  active,
  playing,
  size = 80,
}: {
  artwork: string;
  alt: string;
  active: boolean;
  playing: boolean;
  size?: number;
}) {
  const discSize = Math.round(size * 0.92);
  const peekPx = Math.round(size * 0.34);

  return (
    <div
      className="relative flex-none select-none flex items-center"
      style={{ width: size + peekPx, height: size }}
    >
      {/* Spinning vinyl disc peeking out from the right of the sleeve */}
      <div
        className="absolute top-1/2 -translate-y-1/2 pointer-events-none transition-transform duration-300 ease-out"
        style={{
          right: playing ? 0 : Math.round(peekPx * 0.14),
        }}
      >
        <VinylRecord
          artwork={artwork}
          alt={alt}
          active={active}
          playing={playing}
          size={discSize}
          labelInset={22}
        />
      </div>

      {/* Front square album sleeve */}
      <div
        style={{ width: size, height: size }}
        className="relative z-10 rounded-notch-panel overflow-hidden flex-none shadow-[3px_0_12px_rgba(0,0,0,0.6),0_4px_14px_rgba(0,0,0,0.45)] border border-white/12 bg-notch-faint grid place-items-center"
      >
        {active ? (
          <img
            src={artwork}
            alt={alt}
            draggable={false}
            className="size-full object-cover"
          />
        ) : (
          <Music className="size-6 text-notch-dim" />
        )}
        {/* Subtle right-edge sleeve pocket highlight & inner lip */}
        <span
          aria-hidden
          className="absolute inset-y-0 right-0 w-1 pointer-events-none bg-linear-to-l from-black/45 via-white/10 to-transparent"
        />
      </div>
    </div>
  );
}

export function fmtSecs(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Parses flexible custom timer inputs such as "20", "1h 30m", "90s", or "1:30".
 */
export function parseCustomDurationMs(raw: string): number | null {
  const clean = raw.trim().toLowerCase();
  if (!clean) return null;

  const colon = /^(\d+):(\d{1,2})(?::(\d{1,2}))?$/.exec(clean);
  if (colon) {
    if (colon[3] !== undefined) {
      const h = Number(colon[1]);
      const m = Number(colon[2]);
      const s = Number(colon[3]);
      return Math.max(1000, (h * 3600 + m * 60 + s) * 1000);
    }
    const m = Number(colon[1]);
    const s = Number(colon[2]);
    return Math.max(1000, (m * 60 + s) * 1000);
  }

  let totalSec = 0;
  let matched = false;
  const unitRe = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)/g;
  for (const m of clean.matchAll(unitRe)) {
    matched = true;
    const val = Number(m[1]);
    const unit = m[2][0];
    if (unit === "h") totalSec += val * 3600;
    else if (unit === "m") totalSec += val * 60;
    else totalSec += val;
  }
  if (matched && totalSec > 0) {
    return Math.round(totalSec * 1000);
  }

  const plainNum = Number(clean);
  if (Number.isFinite(plainNum) && plainNum > 0) {
    return Math.round(plainNum * 60_000);
  }
  return null;
}

export type BatteryLiquidTone = { color: string; label: "high" | "mid" | "low" };

/** Adaptive liquid colour: green when healthy or charging, amber, then red. */
export function batteryTone(level: number, charging: boolean): BatteryLiquidTone {
  if (charging || level > 50) return { color: "var(--notch-green)", label: "high" };
  if (level > 20) return { color: "var(--notch-orange)", label: "mid" };
  return { color: "var(--notch-red)", label: "low" };
}

/**
 * Liquid battery fill: rises to `level` on mount and whenever it changes,
 * with two out-of-phase waves on the surface (faster while charging).
 * Fill it into a `relative overflow-hidden` parent; it sits behind content.
 */
export function BatteryLiquid({
  level,
  charging,
}: {
  level: number;
  charging: boolean;
}) {
  const [shown, setShown] = useState(0);
  const pct = Math.max(0, Math.min(100, level));
  const { color } = batteryTone(pct, charging);

  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);

  const dur = charging ? 2.8 : 5.5;
  const wave = "M0,5 Q25,0 50,5 T100,5 T150,5 T200,5 V10 H0 Z";

  return (
    <span className="absolute inset-0 pointer-events-none" aria-hidden>
      <span
        className="absolute inset-x-0 bottom-0"
        style={{
          height: `${shown}%`,
          opacity: shown > 0 ? 1 : 0,
          transition:
            "height 1.4s cubic-bezier(0.25, 0.8, 0.25, 1), opacity 0.4s ease",
        }}
      >
        <svg
          viewBox="0 0 200 10"
          preserveAspectRatio="none"
          className="animate-[liquid-wave_var(--liquid-dur,5.5s)_linear_infinite_reverse] motion-reduce:[animation-play-state:paused] absolute left-0 w-[200%] h-[10px] bottom-[calc(100%-1px)]"
          style={{
            fill: color,
            opacity: 0.45,
            ["--liquid-dur" as string]: `${dur * 1.45}s`,
          }}
        >
          <path d={wave} />
        </svg>
        <svg
          viewBox="0 0 200 10"
          preserveAspectRatio="none"
          className="animate-[liquid-wave_var(--liquid-dur,5.5s)_linear_infinite] motion-reduce:[animation-play-state:paused] absolute left-0 w-[200%] h-[8px] bottom-[calc(100%-1px)]"
          style={{ fill: color, ["--liquid-dur" as string]: `${dur}s` }}
        >
          <path d={wave} />
        </svg>
        <span
          className="absolute inset-0"
          style={{
            background: `linear-gradient(to bottom, ${color}, color-mix(in srgb, ${color} 62%, #000))`,
          }}
        />
      </span>
    </span>
  );
}
