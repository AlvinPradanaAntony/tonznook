import { LyricPairs } from "../features/music/LyricPairs";
import type { LyricPiece } from "../features/music/lyrics";
import { useEffect, useRef } from "react";
import type { TonznookSettings } from "../settings/store";

const RTL_START = /^[^\p{L}]*[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u;

const LYRIC_SCALE: Record<TonznookSettings["lyricsTextSize"], number> = {
  small: 0.9,
  normal: 1,
  large: 1.2,
};

export interface LyricFontMetrics {
  one: number;
  two: number;
  sub: number;
  w1: number;
  w2: number;
  f1: string;
  f2: string;
  fs: string;
}

export function getLyricFonts(settings: TonznookSettings): LyricFontMetrics {
  const k = LYRIC_SCALE[settings.lyricsTextSize] ?? 1;
  const bold = settings.lyricsBold !== false;
  const px = (n: number) => Math.round(n * k * 4) / 4;
  const one = px(12);
  const two = px(12.5);
  const sub = px(10.5);
  const w1 = bold ? 600 : 500;
  const w2 = bold ? 700 : 500;
  return {
    one,
    two,
    sub,
    w1,
    w2,
    f1: `${w1} ${one}px`,
    f2: `${w2} ${two}px`,
    fs: `500 ${sub}px`,
  };
}

let measureCtx: CanvasRenderingContext2D | null = null;

/**
 * Measures the widest line in CSS pixels using Canvas 2D against the runtime body font,
 * matching Poni 1.7.0 `textWidth()`.
 */
export function measureTextWidth(lines: ReadonlyArray<string>, font: string): number {
  if (typeof document === "undefined" || lines.length === 0) return 0;
  if (!measureCtx) {
    measureCtx = document.createElement("canvas").getContext("2d");
  }
  if (!measureCtx) {
    return Math.max(0, ...lines.map((t) => (t?.length ?? 0) * 7));
  }
  const family =
    getComputedStyle(document.body).fontFamily ||
    '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  measureCtx.font = `${font} ${family}`;
  let maxW = 0;
  for (const line of lines) {
    const w = measureCtx.measureText(line || "").width;
    if (w > maxW) maxW = w;
  }
  return maxW;
}

export function measureLyricWidth(
  text: string,
  pieces: readonly LyricPiece[] | undefined,
  mainFont: string,
  readingFont: string,
) {
  return pieces
    ? pieces.reduce((width, piece) => width + Math.max(
        measureTextWidth([piece.text], mainFont),
        measureTextWidth([piece.roman], readingFont),
      ), 0)
    : measureTextWidth([text], mainFont);
}

export function computeKarSpan(
  startMs: number,
  nextMs: number,
  durationSec: number,
  text: string,
): { start: number; dur: number } {
  const trimmed = text.trim();
  const cjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]/.test(trimmed);
  const beats = cjk
    ? trimmed.replace(/\s+/g, "").length * 0.6
    : trimmed.split(/\s+/).filter(Boolean).length;
  const effectiveNext =
    nextMs > startMs ? nextMs : Math.max(startMs + 4000, durationSec * 1000);
  const dur = Math.max(
    300,
    Math.min((effectiveNext - startMs) * 0.9, Math.max(4000, 1000 + beats * 450)),
  );
  return { start: startMs, dur };
}

function syncAnimations(
  anims: Animation[],
  posMs: number,
  startMs: number,
  durMs: number,
  playing: boolean,
) {
  const t = Math.min(durMs, posMs - startMs);
  const shouldRun = playing && t < durMs;
  for (const a of anims) {
    const cur = typeof a.currentTime === "number" ? a.currentTime : null;
    if (cur === null || Math.abs(cur - t) > 220 || !shouldRun) {
      a.currentTime = t;
    }
    if (shouldRun) {
      if (a.playState !== "running") a.play();
    } else if (a.playState !== "paused") {
      a.pause();
    }
  }
}

interface KaraokeLineProps {
  text: string;
  lineKey: string;
  startMs: number;
  nextMs: number;
  durationSec: number;
  posMs: number;
  playing: boolean;
  enabled: boolean;
  live: boolean;
  scrollOverPx?: number;
  pieces?: readonly LyricPiece[];
  readingSize?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Closed-bar karaoke line overlay (Poni 1.7.0 `karLine`): renders the base text dimmed
 * with an animated compositor-level gold clip fill (`--kar-on`) plus optional marquee scroll.
 */
export function KaraokeLine({
  text,
  lineKey,
  startMs,
  nextMs,
  durationSec,
  posMs,
  playing,
  enabled,
  live,
  scrollOverPx = 0,
  pieces,
  readingSize,
  className = "",
  style,
}: KaraokeLineProps) {
  const outerRef = useRef<HTMLSpanElement | null>(null);
  const clipRef = useRef<HTMLElement | null>(null);
  const copyRef = useRef<HTMLElement | null>(null);
  const animsRef = useRef<{ key: string; anims: Animation[] }>({
    key: "",
    anims: [],
  });
  const prevLineKeyRef = useRef<string | null>(null);

  const shouldScroll = scrollOverPx > 1;
  const rtl = RTL_START.test(text);
  const activeKar = enabled && live && text.length > 0;
  const fullKey = [lineKey, text, shouldScroll, Boolean(pieces), startMs, nextMs, durationSec].join("|");

  // Slide new lyric line gently upward when transitioning lines.
  useEffect(() => {
    const outer = outerRef.current;
    const prev = prevLineKeyRef.current;
    prevLineKeyRef.current = lineKey;
    if (!outer || !live || !prev || prev === lineKey) return;
    outer.animate(
      [
        { transform: "translateY(60%)", opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 340, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" },
    );
  }, [lineKey, live]);

  // Attach and synchronize the Web Animations API clip fill.
  useEffect(() => {
    const clip = clipRef.current;
    const copy = copyRef.current;
    if (!activeKar || !clip || !copy) {
      animsRef.current.anims.forEach((a) => a.cancel());
      animsRef.current = { key: "", anims: [] };
      return;
    }

    const span = computeKarSpan(startMs, nextMs, durationSec, text);

    if (animsRef.current.key !== fullKey) {
      animsRef.current.anims.forEach((a) => a.cancel());
      const d = rtl ? 1 : -1;
      const opts: KeyframeAnimationOptions = {
        duration: span.dur,
        easing: "linear",
        fill: "both",
      };
      const a1 = clip.animate(
        [{ transform: `translateX(${d * 100}%)` }, { transform: "none" }],
        opts,
      );
      const a2 = copy.animate(
        [{ transform: `translateX(${-d * 100}%)` }, { transform: "none" }],
        opts,
      );
      animsRef.current = { key: fullKey, anims: [a1, a2] };
    }

    syncAnimations(animsRef.current.anims, posMs, span.start, span.dur, playing);
  }, [activeKar, durationSec, fullKey, nextMs, playing, posMs, rtl, startMs, text]);

  useEffect(() => {
    return () => {
      animsRef.current.anims.forEach((a) => a.cancel());
    };
  }, []);

  const marqueeDur = (() => {
    if (!shouldScroll) return 3;
    const remainSec = Math.max(
      1.8,
      ((nextMs > startMs ? nextMs : durationSec * 1000) - posMs) / 1000,
    );
    const d = Math.ceil(scrollOverPx) + 2;
    return Math.max(d / 80, Math.min(d / 30, remainSec - 1.2));
  })();

  const innerContent = (
    <>
      {pieces ? <LyricPairs pieces={pieces} readingSize={readingSize} /> : text}
      {activeKar && (
        <i ref={clipRef} className="pointer-events-none absolute inset-0 overflow-hidden not-italic" aria-hidden="true">
          <i
            ref={copyRef}
            className={`absolute inset-0 overflow-hidden whitespace-nowrap not-italic text-(--kar-on) before:content-[attr(data-t)] [&_.lyric-reading]:invisible ${
              shouldScroll ? "text-clip" : "text-ellipsis"
            }`}
            data-t={pieces ? undefined : text}
          >
            {pieces && <LyricPairs pieces={pieces} readingSize={readingSize} />}
          </i>
        </i>
      )}
    </>
  );

  return (
    <span
      ref={outerRef}
      dir="auto"
      style={style}
      className={`bidi-plain relative inline-block max-w-full whitespace-nowrap overflow-hidden ${
        activeKar ? "text-(--kar-off)" : ""
      } ${shouldScroll ? "text-clip" : "text-ellipsis"} ${className}`}
    >
      {shouldScroll ? (
        <i
          key={fullKey}
          className="animate-lyr-mq relative inline-block not-italic motion-reduce:animate-none!"
          style={
            {
              ["--mq-dist" as string]: `${rtl ? Math.ceil(scrollOverPx) + 2 : -(Math.ceil(scrollOverPx) + 2)}px`,
              animationPlayState: playing && live ? "running" : "paused",
              ["--mq-dur" as string]: `${marqueeDur.toFixed(2)}s`,
            } as React.CSSProperties
          }
        >
          {innerContent}
        </i>
      ) : (
        innerContent
      )}
    </span>
  );
}

interface KaraokeHomeLineProps {
  text: string;
  lineKey: string;
  startMs: number;
  nextMs: number;
  durationSec: number;
  posMs: number;
  playing: boolean;
  enabled: boolean;
  spanDuration?: number;
}

/**
 * Active Home-tab karaoke lyric line (Poni 1.7.0 `karHome`): gradient band sweeps across
 * the line in reading direction synchronized to media playback position.
 */
export function KaraokeHomeLine({
  text,
  lineKey,
  startMs,
  nextMs,
  durationSec,
  posMs,
  playing,
  enabled,
  spanDuration,
}: KaraokeHomeLineProps) {
  const bandRef = useRef<HTMLSpanElement | null>(null);
  const animRef = useRef<{ key: string; anim: Animation } | null>(null);
  const rtl = RTL_START.test(text);

  useEffect(() => {
    const el = bandRef.current;
    if (!enabled || !el || !text.trim()) {
      animRef.current?.anim.cancel();
      animRef.current = null;
      return;
    }

    const span = spanDuration === undefined ? computeKarSpan(startMs, nextMs, durationSec, text) :
      { start: startMs, dur: spanDuration };
    const key = `${lineKey}|${text}`;
    if (animRef.current?.key !== key) {
      animRef.current?.anim.cancel();
      const ends = rtl ? ["0% 0", "100% 0"] : ["100% 0", "0% 0"];
      const anim = el.animate(
        [{ backgroundPosition: ends[0] }, { backgroundPosition: ends[1] }],
        { duration: span.dur, easing: "linear", fill: "both" },
      );
      animRef.current = { key, anim };
    }
    syncAnimations([animRef.current.anim], posMs, span.start, span.dur, playing);
  }, [durationSec, enabled, lineKey, nextMs, playing, posMs, rtl, spanDuration, startMs, text]);

  useEffect(() => {
    return () => {
      animRef.current?.anim.cancel();
    };
  }, []);

  if (!enabled) {
    return <span>{text}</span>;
  }

  return (
    <span
      ref={bandRef}
      className={`bg-size-[200%_100%] bg-no-repeat bg-clip-text text-transparent text-shadow-none box-decoration-slice ${
        rtl
          ? "bg-position-[0_0] bg-[linear-gradient(90deg,var(--kar-off)_49.6%,var(--kar-on)_50.4%)]"
          : "bg-position-[100%_0] bg-[linear-gradient(90deg,var(--kar-on)_49.6%,var(--kar-off)_50.4%)]"
      }`}
    >
      {text}
    </span>
  );
}
