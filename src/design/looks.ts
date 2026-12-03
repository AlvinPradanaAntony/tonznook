export type LookKind =
  | "black"
  | "color"
  | "wallpaper"
  | "glass"
  | "blur"
  | "dock"
  | "clear";
export type EffectiveLookKind = "black" | "color" | "glass" | "blur" | "clear";
export type DockStyleKind =
  | "black"
  | "white"
  | "clear"
  | "frosted"
  | "midnight"
  | "wallpaper";
export type ClockSize = "small" | "normal" | "large" | "xlarge";

export const LOOK_PRESETS: ReadonlyArray<{
  id: Exclude<LookKind, "clear">;
  label: string;
  shortLabel: string;
  desc: string;
}> = [
  {
    id: "black",
    label: "Black",
    shortLabel: "Black",
    desc: "The classic notch.",
  },
  {
    id: "color",
    label: "Color",
    shortLabel: "Color",
    desc: "Any color you like, picked under this row. The text turns dark on a light one.",
  },
  {
    id: "wallpaper",
    label: "Wallpaper color",
    shortLabel: "Wallpaper",
    desc: "The main color of the wallpaper on its display. Automatic text contrast adapts automatically.",
  },
  {
    id: "glass",
    label: "Glass",
    shortLabel: "Glass",
    desc: "See-through, with a light edge.",
  },
  {
    id: "blur",
    label: "Frosted glass",
    shortLabel: "Frosted",
    desc: "See-through, and blurs what's behind it. Needs Windows 11 with Transparency effects on; otherwise it looks like Glass.",
  },
  {
    id: "dock",
    label: "Same as the Dock",
    shortLabel: "Dock",
    desc: "Follows the style picked in Dock style.",
  },
];

export const DOCK_STYLE_OPTIONS: ReadonlyArray<{
  id: DockStyleKind;
  label: string;
}> = [
  { id: "black", label: "Black" },
  { id: "white", label: "White" },
  { id: "clear", label: "Clear" },
  { id: "frosted", label: "Frosted" },
  { id: "midnight", label: "Midnight" },
  { id: "wallpaper", label: "Wallpaper" },
];

export const COLOR_SWATCHES = [
  "#1c2b4d",
  "#3b1f5e",
  "#0f4a46",
  "#5c1a24",
  "#2c2c2e",
  "#f2f2f7",
  "#f6c1d0",
  "#ffd166",
] as const;

export const WALLPAPER_SAMPLE_SWATCHES = [
  "#dfe4ec",
  "#2c2c2e",
  "#1f3b64",
  "#1f4a3c",
  "#4a2842",
  "#f2e6d8",
] as const;

export const CLOCK_SCALE: Record<ClockSize, number> = {
  small: 0.85,
  normal: 1,
  large: 1.25,
  xlarge: 1.5,
};

type Rgb = [number, number, number];

export function parseHexRgb(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return null;
  const full =
    m[1].length === 3 ? m[1].replace(/./g, (ch) => ch + ch) : m[1];
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

export function rgbToHex([r, g, b]: Rgb): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function relativeLuminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Computes whether dark ink (#1d1d1f) yields higher WCAG contrast than light ink (#ffffff)
 * (direct match with poni-frontend darkInk contrast test).
 */
export function computeInkDark(hexOrRgb: string | Rgb): boolean {
  const rgb =
    typeof hexOrRgb === "string" ? parseHexRgb(hexOrRgb) : hexOrRgb;
  if (!rgb) return false;
  const L = relativeLuminance(rgb);
  return (L + 0.05) / 0.062 > 1.05 / (L + 0.05);
}

export function clampAccentLuminance(
  hex: string,
  minLum = 0.3,
  maxLum = 0.85,
): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return "#ffffff";
  const lum = relativeLuminance(rgb);
  if (lum >= minLum && lum <= maxLum) return rgbToHex(rgb);

  const targetLum = lum < minLum ? minLum : maxLum;
  const toward: Rgb = lum < minLum ? [255, 255, 255] : [18, 18, 22];
  let lo = 0;
  let hi = 1;
  let best = rgb;
  for (let i = 0; i < 12; i++) {
    const t = (lo + hi) / 2;
    const candidate: Rgb = [
      rgb[0] + (toward[0] - rgb[0]) * t,
      rgb[1] + (toward[1] - rgb[1]) * t,
      rgb[2] + (toward[2] - rgb[2]) * t,
    ];
    const cLum = relativeLuminance(candidate);
    best = candidate;
    if ((lum < minLum && cLum < targetLum) || (lum > maxLum && cLum > targetLum)) {
      lo = t;
    } else {
      hi = t;
    }
  }
  return rgbToHex(best);
}

export function applyWarmMix(
  rgb: Rgb,
  strengthPct: number,
  isColorLook: boolean,
): Rgb {
  const strength = Math.max(0, Math.min(100, strengthPct)) / 100;
  if (strength <= 0) return rgb;
  const weight = strength * (isColorLook ? 0.06 : 0.1);
  const warm: Rgb = [255, 143, 61]; // #ff8f3d
  return [
    Math.round(rgb[0] * (1 - weight) + warm[0] * weight),
    Math.round(rgb[1] * (1 - weight) + warm[1] * weight),
    Math.round(rgb[2] * (1 - weight) + warm[2] * weight),
  ];
}

export function computeClockFont(
  closedHeight: number,
  clockSize: ClockSize,
): number {
  const h = Math.max(20, closedHeight);
  const k = CLOCK_SCALE[clockSize] ?? 1;
  if (k > 1) {
    return Math.round(Math.min(h * 0.7, Math.max(10, h * 0.38) * k) * 4) / 4;
  }
  const base = Math.max(10, Math.min(14, h * 0.38));
  return k < 1 ? Math.max(9, Math.round(base * k * 4) / 4) : base;
}

export function computeClockWeights(clockBold: boolean): {
  time: number;
  day: number;
} {
  return clockBold ? { time: 750, day: 700 } : { time: 600, day: 500 };
}

export interface LookTheme {
  effectiveLook: EffectiveLookKind;
  wantsBlur: boolean;
  inkDark: boolean;
  bgCss: string;
  accentHex: string;
  accent2Hex: string;
  cssVars: Record<string, string>;
}

const DOCK_LOOK_MAP: Record<
  DockStyleKind,
  { kind: EffectiveLookKind; hex?: string; useWallpaper?: boolean }
> = {
  black: { kind: "black" },
  white: { kind: "color", hex: "#f2f2f7" },
  clear: { kind: "clear" },
  frosted: { kind: "blur" },
  midnight: { kind: "color", hex: "#141c35" },
  wallpaper: { kind: "color", useWallpaper: true },
};

export function resolveEffectiveLook(opts: {
  look: LookKind;
  dockStyle?: DockStyleKind;
  notchColor?: string;
  wallpaperColor?: string;
}): { effectiveKind: EffectiveLookKind; colorHex: string } {
  const {
    look,
    dockStyle = "black",
    notchColor = "#1c2b4d",
    wallpaperColor = "#dfe4ec",
  } = opts;

  if (look === "dock") {
    const mapped = DOCK_LOOK_MAP[dockStyle] ?? DOCK_LOOK_MAP.black;
    return {
      effectiveKind: mapped.kind,
      colorHex: mapped.useWallpaper
        ? wallpaperColor
        : mapped.hex ?? notchColor,
    };
  }
  if (look === "wallpaper") {
    return { effectiveKind: "color", colorHex: wallpaperColor };
  }
  if (look === "color") {
    return { effectiveKind: "color", colorHex: notchColor };
  }
  if (look === "glass" || look === "blur" || look === "clear") {
    return { effectiveKind: look, colorHex: "#000000" };
  }
  return { effectiveKind: "black", colorHex: "#000000" };
}

export interface LookPreviewPaint {
  fill: string;
  edge?: string;
  blur?: boolean;
  dark?: boolean;
}

/**
 * Returns miniature thumbnail paint tokens matching Poni 1.7.0 `lookPaint()`.
 */
export function getLookPreviewPaint(
  kind: LookKind,
  opts: {
    dockStyle?: DockStyleKind;
    notchColor?: string;
    wallpaperColor?: string;
  },
): LookPreviewPaint {
  const resolved = resolveEffectiveLook({ look: kind, ...opts });
  switch (resolved.effectiveKind) {
    case "glass":
      return { fill: "rgba(20, 20, 24, 0.55)", edge: "rgba(255, 255, 255, 0.26)" };
    case "clear":
      return { fill: "rgba(255, 255, 255, 0.14)", edge: "rgba(255, 255, 255, 0.5)" };
    case "blur":
      return {
        fill: "rgba(18, 18, 22, 0.34)",
        edge: "rgba(255, 255, 255, 0.26)",
        blur: true,
      };
    case "color": {
      const rgb = parseHexRgb(resolved.colorHex) ?? [28, 43, 77];
      return {
        fill: rgbToHex(rgb),
        dark: computeInkDark(rgb),
      };
    }
    default:
      return { fill: "#000000", dark: false };
  }
}

export function frostInset(r: number): number {
  if (r <= 0) return 0;
  return Math.max(1, Math.ceil(r - Math.max(0, r - 0.5) * Math.SQRT1_2));
}

export function buildLookTheme(opts: {
  look: LookKind;
  dockStyle?: DockStyleKind;
  notchColor: string;
  wallpaperColor?: string;
  frostAvailable?: boolean;
  warmNight: boolean;
  warmNightStrength: number;
  isOpen: boolean;
  accentHex: string;
  accent2Hex: string;
  colorGlow: boolean;
}): LookTheme {
  const {
    look,
    dockStyle,
    notchColor,
    wallpaperColor,
    frostAvailable = true,
    warmNight,
    warmNightStrength,
    isOpen,
    accentHex,
    accent2Hex,
    colorGlow,
  } = opts;

  const resolved = resolveEffectiveLook({
    look,
    dockStyle,
    notchColor,
    wallpaperColor,
  });
  const wantsBlur = resolved.effectiveKind === "blur";
  const effectiveKind: EffectiveLookKind =
    wantsBlur && !frostAvailable ? "glass" : resolved.effectiveKind;
  const colorHex = resolved.colorHex;

  const baseRgb: Rgb =
    effectiveKind === "color"
      ? parseHexRgb(colorHex) ?? [28, 43, 77]
      : effectiveKind === "glass"
        ? [20, 20, 24]
        : effectiveKind === "blur"
          ? [18, 18, 22]
          : effectiveKind === "clear"
            ? isOpen
              ? [26, 26, 32]
              : [255, 255, 255]
            : [0, 0, 0];

  const mixedRgb = warmNight
    ? applyWarmMix(baseRgb, warmNightStrength, effectiveKind === "color")
    : baseRgb;

  const alpha =
    effectiveKind === "glass"
      ? isOpen
        ? 0.7
        : 0.55
      : effectiveKind === "blur"
        ? isOpen
          ? 0.5
          : 0.34
        : effectiveKind === "clear"
          ? isOpen
            ? 0.62
            : 0.11
          : 1;

  const bgCss =
    alpha < 1
      ? `rgba(${mixedRgb[0]}, ${mixedRgb[1]}, ${mixedRgb[2]}, ${alpha})`
      : `rgb(${mixedRgb[0]}, ${mixedRgb[1]}, ${mixedRgb[2]})`;

  const inkDark = effectiveKind === "color" && computeInkDark(mixedRgb);

  const rawAccent = colorGlow ? clampAccentLuminance(accentHex) : "#ffffff";
  const clampedAccent2 = colorGlow
    ? clampAccentLuminance(accent2Hex, 0.25, 0.8)
    : "#a0a0aa";

  const ringCss =
    effectiveKind === "clear"
      ? "rgba(40, 40, 48, 0.7)"
      : effectiveKind === "glass"
        ? "rgba(20, 20, 24, 0.85)"
        : effectiveKind === "blur"
          ? "rgba(18, 18, 22, 0.85)"
          : bgCss;

  const isTranslucent =
    effectiveKind === "glass" ||
    effectiveKind === "blur" ||
    effectiveKind === "clear";

  const cssVars: Record<string, string> = inkDark
    ? {
        "--bg": bgCss,
        "--ring": ringCss,
        "--notch-bg": bgCss,
        "--notch-ring": ringCss,
        "--notch-text": "#1d1d1f",
        "--notch-dim": "rgba(0, 0, 0, 0.55)",
        "--notch-faint": "rgba(0, 0, 0, 0.07)",
        "--notch-card": "rgba(0, 0, 0, 0.06)",
        "--notch-border": "rgba(0, 0, 0, 0.12)",
        "--notch-fg": "0, 0, 0",
        "--accent": rawAccent,
        "--accent2": clampedAccent2,
        "--notch-blue": "#0a6bd6",
        "--notch-green": "#1c9a46",
        "--notch-red": "#d1342a",
        "--notch-orange": "#bd6200",
        "--notch-yellow": "#8f7200",
        "--notch-purple": "#9440c6",
        "--kar-on": "#1d1d1f",
        "--kar-off": "rgba(0, 0, 0, 0.42)",
        colorScheme: "light",
      }
    : {
        "--bg": bgCss,
        "--ring": ringCss,
        "--notch-bg": bgCss,
        "--notch-ring": ringCss,
        "--notch-text": "#f5f5f7",
        "--notch-dim": isTranslucent ? "#a7a7ac" : "#8e8e93",
        "--notch-faint": "rgba(255, 255, 255, 0.08)",
        "--notch-card": isTranslucent
          ? "rgba(0, 0, 0, 0.28)"
          : "rgba(255, 255, 255, 0.055)",
        "--notch-border": "rgba(255, 255, 255, 0.1)",
        "--notch-fg": "255, 255, 255",
        "--accent": rawAccent,
        "--accent2": clampedAccent2,
        "--notch-blue": "#0a84ff",
        "--notch-green": "#30d158",
        "--notch-red": "#ff453a",
        "--notch-orange": "#ff9f0a",
        "--notch-yellow": "#ffd60a",
        "--notch-purple": "#bf5af2",
        "--kar-on": "#ffd60a",
        "--kar-off": "rgba(255, 255, 255, 0.58)",
        colorScheme: "dark",
      };

  return {
    effectiveLook: effectiveKind,
    wantsBlur,
    inkDark,
    bgCss,
    accentHex: rawAccent,
    accent2Hex: clampedAccent2,
    cssVars,
  };
}
