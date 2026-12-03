import type { CSSProperties } from "react";
import {
  COMPACT_CLOCK_COLORS,
  COMPACT_CLOCK_DATE_GAP,
  compactClockUnits,
  type CompactClockColor,
  type CompactClockStyle,
} from "../design/compactClock";
import { computeClockWeights } from "../design/looks";

const PIXELS = [
  "111101101101111", "010110010010111", "111001111100111",
  "111001011001111", "101101111001001", "111100111001111",
  "111100111101111", "111001010010010", "111101111101111",
  "111101111001111",
];

// Top, upper-right, lower-right, bottom, lower-left, upper-left, middle.
const SEGMENTS = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];

const SEGMENT_POS: Record<string, string> = {
  a: "top-0 inset-x-[.12em] h-[.105em]",
  d: "bottom-0 inset-x-[.12em] h-[.105em]",
  g: "top-[.51em] inset-x-[.12em] h-[.105em]",
  b: "top-[.12em] right-0 w-[.105em] h-[.40em]",
  c: "bottom-[.12em] right-0 w-[.105em] h-[.40em]",
  f: "top-[.12em] left-0 w-[.105em] h-[.40em]",
  e: "bottom-[.12em] left-0 w-[.105em] h-[.40em]",
};

const CLOCK_FACE_CLS: Partial<Record<CompactClockStyle, string>> = {
  terminal: "font-mono",
  zen: "font-[Georgia,serif]",
  hud: "border-y border-current/28 hud-scanlines outline-1 outline-dashed -outline-offset-3 outline-current/40 font-mono",
  ring: "rounded-[100vmax] outline-[.11em] -outline-offset-[.25em] outline-current/58",
  lcd: "rounded-[.28em] bg-current/18 shadow-[inset_0_0_0_1px_color-mix(in_srgb,currentColor_30%,transparent)]",
};

const CLOCK_DIGIT_CLS: Partial<Record<CompactClockStyle, string>> = {
  flip: 'relative grid place-items-center w-[.83em] h-[1.48em] mx-[.06em] rounded-[.23em] bg-current/17 after:content-[""] after:absolute after:inset-[50%_0_auto] after:border-t after:border-[color-mix(in_srgb,var(--notch-card)_85%,transparent)]',
  nixie:
    "grid place-items-center w-[.83em] h-[1.63em] mx-[.06em] border border-current/38 rounded-[.6em_.6em_.23em_.23em] bg-[radial-gradient(ellipse_at_50%_90%,color-mix(in_srgb,currentColor_23%,transparent),transparent_75%)] [text-shadow:0_0_.24em_currentColor]",
};

function ClockGlyph({ character, style }: {
  character: string;
  style: CompactClockStyle;
}) {
  if (character === ":") return <span>:</span>;
  if (style === "pixel" || style === "dots") {
    return (
      <span
        className={
          style === "dots"
            ? "mx-[.07em] grid auto-rows-[.19em] grid-cols-[repeat(3,.19em)] gap-[.07em]"
            : "mx-[.07em] grid auto-rows-[.18em] grid-cols-[repeat(3,.18em)] gap-[.055em]"
        }
      >
        {Array.from(PIXELS[Number(character)], (pixel, index) => {
          const on = pixel === "1";
          return (
            <i
              key={index}
              className={`${style === "dots" ? "rounded-full" : "rounded-[.022em]"} ${
                on ? (style === "pixel" ? "opacity-100" : "bg-current opacity-100") : "bg-current opacity-13"
              }`}
              style={
                style === "pixel" && on
                  ? {
                      background: `color-mix(in srgb, currentColor calc(45% + ${Math.floor(index / 3)} * 12%), #ef9cb3)`,
                    }
                  : undefined
              }
            />
          );
        })}
      </span>
    );
  }
  if (style === "retro" || style === "lcd") {
    return (
      <span
        className={`relative mx-[.06em] h-[1.12em] w-[.69em] ${
          style === "retro" ? "drop-shadow-[0_0_.13em_currentColor]" : ""
        }`}
      >
        {Array.from("abcdefg", (segment) => {
          const on = SEGMENTS[Number(character)].includes(segment);
          return (
            <i
              key={segment}
              className={`absolute rounded-[.07em] bg-current ${SEGMENT_POS[segment]} ${on ? "opacity-100" : "opacity-15"}`}
            />
          );
        })}
      </span>
    );
  }
  return <span className={CLOCK_DIGIT_CLS[style]}>{character}</span>;
}

export function CompactClock({
  style, color, now, h24, time, date, fontSize, bold, compact = false,
}: {
  style: CompactClockStyle;
  color: CompactClockColor;
  now: number;
  h24: boolean;
  time: string;
  date?: string;
  fontSize: number;
  bold: boolean;
  compact?: boolean;
}) {
  const weights = computeClockWeights(bold);
  const ink = COMPACT_CLOCK_COLORS[color].color;
  const day = date && (
    <span className="text-notch-dim" style={{ fontWeight: weights.day }}>{date}</span>
  );
  const rootCls =
    "inline-flex flex-none items-center gap-(--compact-clock-date-gap) whitespace-nowrap tabular-nums text-(--compact-clock-ink,var(--notch-text)) in-[.ink-dark]:text-[color-mix(in_srgb,var(--compact-clock-ink,var(--notch-text))_44%,var(--notch-text))]";
  const rootStyle = {
    "--compact-clock-ink": ink,
    "--compact-clock-date-gap": `${COMPACT_CLOCK_DATE_GAP}px`,
    fontSize,
    fontWeight: weights.time,
  } as CSSProperties;
  if (style === "standard") {
    return <span className={rootCls} style={rootStyle}>{day}<span>{time}</span></span>;
  }

  const local = new Date(now);
  const hours = local.getHours();
  const minutes = local.getMinutes();
  const hourText = h24 ? String(hours).padStart(2, "0") : String(hours % 12 || 12);
  const digits = `${hourText}:${String(minutes).padStart(2, "0")}`;
  const hourAngle = ((hours % 12) + minutes / 60) * 30;
  const units = compactClockUnits(style, h24, compact);
  return (
    <span className={rootCls} style={rootStyle} role="img" aria-label={date ? `${date}, ${time}` : time}>
      <span className="inline-flex flex-none items-center gap-(--compact-clock-date-gap) whitespace-nowrap tabular-nums" aria-hidden="true">
        {day}
        <span
          className={`inline-flex flex-none items-center justify-center leading-none ${CLOCK_FACE_CLS[style] ?? ""}`}
          style={{ width: `${units.width}em`, height: `${units.height}em` }}
        >
          {style === "analog" && (
            <span
              className={`relative size-[1.95em] rounded-full border border-current bg-[radial-gradient(circle,currentColor_.065em,transparent_.08em)] ${
                compact ? "me-0" : "me-[.4em]"
              }`}
            >
              <i
                className="absolute bottom-1/2 left-[calc(50%-.055em)] h-[.5em] w-[.11em] origin-bottom rounded-[.09em] bg-current"
                style={{ transform: `rotate(${hourAngle}deg)` }}
              />
              <i
                className="absolute bottom-1/2 left-[calc(50%-.055em)] h-[.75em] w-[.11em] origin-bottom rounded-[.09em] bg-current opacity-80"
                style={{ transform: `rotate(${minutes * 6}deg)` }}
              />
            </span>
          )}
          <span
            className={`inline-flex items-center justify-center ${
              style === "clean" ? "border-b-[.08em] border-current pb-[.08em]" : ""
            } ${style === "zen" ? "tracking-[.07em]" : ""} ${
              style === "terminal"
                ? `before:me-[.3em] before:opacity-65 before:content-[">"] ${
                    compact
                      ? ""
                      : 'after:ms-[.26em] after:h-[.7em] after:w-[.24em] after:bg-current after:opacity-70 after:content-[""]'
                  }`
                : ""
            } ${style === "analog" && compact ? "hidden" : ""}`}
          >
            {Array.from(digits, (character, index) => (
              <ClockGlyph key={index} style={style} character={character} />
            ))}
          </span>
          {!h24 && <span className="ms-[.35em] text-[.58em] tracking-[.04em]">{hours < 12 ? "AM" : "PM"}</span>}
        </span>
      </span>
    </span>
  );
}
