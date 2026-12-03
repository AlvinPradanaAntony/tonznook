export const COMPACT_CLOCK_STYLES = {
  standard: { label: "Standard", width: 0, height: 0 },
  clean: { label: "Clean", width: 3.65, height: 1.45 },
  pixel: { label: "Pixel Dusk", width: 4.1, height: 1.8 },
  dots: { label: "Dots", width: 4.45, height: 1.8 },
  retro: { label: "Retro Clock", width: 4.5, height: 1.85 },
  terminal: { label: "Terminal", width: 5.35, height: 1.55 },
  zen: { label: "Zen", width: 3.65, height: 1.45 },
  hud: { label: "Cyber HUD", width: 5.55, height: 1.95 },
  flip: { label: "Flip", width: 4.65, height: 2.1 },
  nixie: { label: "Nixie", width: 4.9, height: 2.2 },
  ring: { label: "Ring", width: 5.85, height: 2.05 },
  lcd: { label: "LCD", width: 4.75, height: 2.05 },
  analog: { label: "Analog", width: 6, height: 2.55 },
} as const;

export const COMPACT_CLOCK_COLORS = {
  theme: { label: "Theme text", color: "var(--notch-text)" },
  accent: { label: "Theme accent", color: "var(--accent)" },
  amber: { label: "Amber", color: "#ffbd59" },
  copper: { label: "Copper", color: "#ff8865" },
  rose: { label: "Rose", color: "#ff8caf" },
  violet: { label: "Violet", color: "#c4a6ff" },
  blue: { label: "Blue", color: "#8fbaff" },
  cyan: { label: "Cyan", color: "#72d8eb" },
  mint: { label: "Mint", color: "#86e4b6" },
  lime: { label: "Lime", color: "#c4df86" },
} as const;

export type CompactClockStyle = keyof typeof COMPACT_CLOCK_STYLES;
export type CompactClockColor = keyof typeof COMPACT_CLOCK_COLORS;

export const COMPACT_CLOCK_DATE_GAP = 6;

export function normalizeCompactClockStyle(value: unknown): CompactClockStyle {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(COMPACT_CLOCK_STYLES, value)
    ? value as CompactClockStyle
    : "standard";
}

export function normalizeCompactClockColor(value: unknown): CompactClockColor {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(COMPACT_CLOCK_COLORS, value)
    ? value as CompactClockColor
    : "theme";
}

export function compactClockUnits(style: CompactClockStyle, h24: boolean, compact = false) {
  const { width, height } = COMPACT_CLOCK_STYLES[style];
  let faceWidth: number = width;
  if (compact) {
    if (style === "analog") faceWidth = height;
    if (style === "ring" || style === "terminal" || style === "hud") faceWidth = 4.1;
  }
  return { width: faceWidth + (h24 ? 0 : 1.5), height };
}

export function fitCompactClock(
  style: CompactClockStyle,
  h24: boolean,
  preferredFont: number,
  availableWidth: number,
  availableHeight: number,
  dateTextWidth: number,
) {
  const units = compactClockUnits(style, h24);
  const dateGap = dateTextWidth > 0 ? COMPACT_CLOCK_DATE_GAP : 0;
  const dateUnits = dateTextWidth / preferredFont;
  const fontFor = (width: number) => Math.min(
    preferredFont,
    (availableWidth - dateGap) / (width + dateUnits),
    availableHeight / units.height,
  );
  const minFont = Math.min(preferredFont, 8);
  const fullFont = fontFor(units.width);
  const compact = fullFont < minFont;
  const fittedFont = compact
    ? fontFor(compactClockUnits(style, h24, true).width)
    : fullFont;
  return { fontSize: Math.max(minFont, fittedFont), compact, fits: fittedFont >= minFont };
}
