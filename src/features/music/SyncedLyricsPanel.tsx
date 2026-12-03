import { isNative, openExternal } from "../../platform/windowBridge";
import { useSettings } from "../../settings/store";
import { LyricPairs } from "./LyricPairs";
import { activeLineIndex, LYRIC_BREAK_MS, LYRIC_LEAD_MS, LYRIC_SOURCE_DETAILS, readings, type LyricLine } from "./lyrics";
import { usePlayback } from "./Playback";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { demoActions } from "../../demo/demoStore";
import { computeKarSpan, KaraokeHomeLine } from "../../notch/KaraokeText";

// Per-distance look of a line relative to the active one.
const OPACITY = [1, 0.5, 0.3, 0.16];
const BLUR_PX = [0, 0.6, 1.6, 3];
const FADE_MASK =
  "linear-gradient(to bottom, transparent 0%, #000 24%, #000 76%, transparent 100%)";
const INTRO: LyricLine = { id: -1, timeMs: 0, text: "" };

/**
 * Seamless synced-lyrics column: no header or divider, the active line stays
 * vertically centred, neighbours fade and blur with distance, and the top and
 * bottom edges dissolve through a mask.
 */
export function SyncedLyricsPanel({
  trackId,
  lines,
  durationSec,
  posMs,
  playing,
  karaoke,
  className = "flex-1",
}: {
  trackId: string;
  lines: readonly LyricLine[];
  durationSec: number;
  posMs: number;
  playing: boolean;
  karaoke: boolean;
  className?: string;
}) {
  const settings = useSettings();
  const { active, controls, dispatch, documentKind, lyricSource } = usePlayback();
  const firstTime = lines[0]?.timeMs;
  const synced = firstTime != null;
  const hasIntro = synced && firstTime >= LYRIC_BREAK_MS;
  const rows = useMemo(() => hasIntro ? [INTRO, ...lines] : lines, [hasIntro, lines]);
  const lyricMs = posMs + LYRIC_LEAD_MS;
  const activeIdx = Math.max(0, activeLineIndex(lines, lyricMs) + Number(hasIntro));
  const source = lyricSource ? LYRIC_SOURCE_DETAILS[lyricSource] : null;
  const credit = source && (
    <a
      href={source.url}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void openExternal(source.url);
      }}
      className="self-end shrink-0 px-2 text-notch-2xs text-notch-dim hover:underline focus-visible:underline"
    >
      Lyrics from {source.name}
    </a>
  );
  const viewportRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [shift, setShift] = useState(0);
  const [animate, setAnimate] = useState(false);

  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const el = lineRefs.current[activeIdx];
    if (!vp || !el) return;
    const centerActiveLine = () => {
      setShift(vp.clientHeight / 2 - (el.offsetTop + el.offsetHeight / 2));
    };
    centerActiveLine();
    const observer = new ResizeObserver(centerActiveLine);
    observer.observe(vp);
    observer.observe(el.parentElement ?? el);
    return () => observer.disconnect();
  }, [activeIdx, trackId, rows]);

  // Enable the glide only after the first placement so it doesn't fly in.
  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, []);

  if (lines.length === 0 && isNative) {
    const text = !active ? "Nothing playing" :
      settings.lyricSources.length === 0 ? "No lyrics sources enabled" :
      documentKind === "instrumental" ? "Instrumental" :
      documentKind === "unavailable" ? "Lyrics temporarily unavailable" :
      documentKind === "missing" ? "No matching lyrics" : "Looking up lyrics…";
    return (
      <div className={`flex min-w-0 flex-col ${className}`}>
        <p role="status" className="m-auto text-center text-sm text-notch-dim">{text}</p>
        {credit}
      </div>
    );
  }
  if (!synced && lines.length > 0) {
    return (
      <div className={`flex h-full min-w-0 flex-col ${className}`}>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 text-center">
          {lines.map((line) => {
            const pieces = readings(line, settings.lyricsPronunciation);
            return (
              <p key={line.id} className="my-2 whitespace-pre-wrap wrap-break-word text-notch-lg">
                {pieces ? <LyricPairs pieces={pieces} wrap /> : line.text}
              </p>
            );
          })}
        </div>
        {credit}
      </div>
    );
  }

  return (
    <div className={`relative flex min-w-0 h-full flex-col group/lyrics ${className}`}>
      <div
        ref={viewportRef}
        className="relative min-h-0 flex-1 overflow-hidden"
        style={{ maskImage: FADE_MASK, WebkitMaskImage: FADE_MASK }}
      >
        <div
          className="relative flex flex-col gap-3.5 motion-reduce:transition-none!"
          style={{
            transform: `translateY(${shift}px)`,
            transition: animate
              ? "transform 520ms cubic-bezier(0.22, 0.8, 0.24, 1)"
              : "none",
          }}
        >
          {rows.map((line, idx) => {
            const d = Math.abs(idx - activeIdx);
            const isNow = d === 0;
            const startMs = line.timeMs ?? 0;
            const pieces = readings(line, settings.lyricsPronunciation);
            const nextMs = rows[idx + 1]?.timeMs ?? durationSec * 1000;
            const silence = !line.text.trim();
            const span = isNow && karaoke && pieces ? computeKarSpan(startMs, nextMs, durationSec, line.text) : null;
            const length = Math.max(1, line.text.length);
            const offsets: number[] = [];
            let lengthSoFar = 0;
            for (const piece of pieces ?? []) {
              offsets.push(lengthSoFar);
              lengthSoFar += piece.text.length;
            }
            return (
              <button
                key={`${trackId}:${line.id}`}
                ref={(el) => {
                  lineRefs.current[idx] = el;
                }}
                type="button"
                aria-current={isNow ? "true" : undefined}
                aria-label={silence ? (line === INTRO ? "Instrumental intro" : "Instrumental break") : undefined}
                tabIndex={d > 3 ? -1 : 0}
                disabled={!controls.seek || line === INTRO}
                onClick={() => dispatch({ action: "seek", millis: startMs })}
                className={`bidi-plain px-2 text-center text-notch-lg leading-snug motion-reduce:transition-none! ${
                  isNow
                    ? "font-bold text-notch-text [--kar-off:var(--notch-text)]"
                    : "font-semibold text-notch-dim hover:opacity-90!"
                } ${d > 3 ? "pointer-events-none" : ""}`}
                style={{
                  opacity: OPACITY[d] ?? 0,
                  filter: `blur(${BLUR_PX[d] ?? 4}px)`,
                  transition: "opacity 420ms ease, filter 420ms ease",
                }}
              >
                {silence ? (
                  <span aria-hidden="true">•••</span>
                ) : pieces ? (
                  <LyricPairs
                    pieces={pieces}
                    wrap
                    paint={span ? (text, index) => {
                      const pieceStart = span.start + span.dur * offsets[index] / length;
                      const pieceDuration = span.dur * text.length / length;
                      return (
                        <KaraokeHomeLine
                          text={text}
                          lineKey={`${trackId}:${idx}:${index}`}
                          startMs={pieceStart}
                          nextMs={nextMs}
                          durationSec={durationSec}
                          posMs={lyricMs}
                          playing={playing}
                          enabled={karaoke}
                          spanDuration={pieceDuration}
                        />
                      );
                    } : undefined}
                  />
                ) : isNow ? (
                  <KaraokeHomeLine
                    text={line.text}
                    lineKey={`${trackId}:${idx}`}
                    startMs={startMs}
                    nextMs={nextMs}
                    durationSec={durationSec}
                    posMs={lyricMs}
                    playing={playing}
                    enabled={karaoke}
                  />
                ) : (
                  line.text
                )}
              </button>
            );
          })}
        </div>
      </div>
      {credit}

      {!isNative && <button
        type="button"
        onClick={() => demoActions.startKaraokeDemo()}
        title="Karaoke demo"
        className="absolute top-0 right-0 z-10 px-2 py-0.5 rounded-full bg-notch-fg/10 hover:bg-notch-fg/18 text-notch-2xs font-semibold opacity-0 group-hover/lyrics:opacity-100 focus-visible:opacity-100 motion-safe:transition-opacity"
      >
        Karaoke Demo
      </button>}
    </div>
  );
}
