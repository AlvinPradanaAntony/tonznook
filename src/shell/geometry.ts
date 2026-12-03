import type { HitRect } from "../platform/windowBridge";
import type { TonznookSettings } from "../settings/store";

export type PositionMode = "anchored" | "floating" | "line";
export type NotchMode = "closed" | "peek" | "open";
export type NotchLayoutStyle = "classic" | "bento";

export interface NotchLayout {
  centerOffset?: number;
  w: number;
  h: number;
  closedH: number;
  r: number;
  ear: number;
  earY: number;
  gap: number;
  openW: number;
  floating: boolean;
  curveOwn: boolean;
}

export const ACTIVITY_GAP = 8;
export const ACTIVITY_EDGE = 4;

export function computeActivityComposition(
  viewport: number,
  width: number,
  minWidth: number,
  ear: number,
  leftWidth: number,
  rightWidth: number,
  center = viewport / 2,
) {
  const fit = (left: number, right: number) => {
    const leftSpace = left > 0 ? left + ACTIVITY_GAP : 0;
    const rightSpace = right > 0 ? right + ACTIVITY_GAP : 0;
    const reserved = leftSpace + rightSpace;
    const donation = Math.min(width - minWidth, 64, Math.round(reserved * 0.45));
    return {
      width: width - donation,
      offset: center - viewport / 2 + (leftSpace - rightSpace) / 2,
      left: left > 0,
      right: right > 0,
      fits: width - donation + reserved + 2 * (ear + ACTIVITY_EDGE) <=
        2 * Math.min(center, viewport - center),
    };
  };
  const both = fit(leftWidth, rightWidth);
  if (both.fits) return both;
  const left = fit(leftWidth, 0);
  if (left.fits && left.left) return left;
  const right = fit(0, rightWidth);
  return right.fits && right.right ? right : fit(0, 0);
}

export const WINDOW_BOUNDS = {
  WIDTH: 840,
  HEIGHT: 560,
  MAX_NOTCH_W: 720,
  MAX_NOTCH_BOTTOM_Y: 544,
} as const;

export const DOCK_LAYOUT = {
  GAP: 10,
  HEIGHT: 36,
  HIT_BOTTOM: 340,
} as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function curveSize(settings: TonznookSettings): number {
  const v = Math.round(Number(settings.notchCurve || 0));
  return v > 0 ? clamp(v, 4, 28) : 0;
}

function floatingTopGap(topGap: number): number {
  return clamp(topGap || 10, 4, 24);
}

export function compactClockBounds(settings: TonznookSettings) {
  const floating = settings.positionMode === "floating";
  const ear = floating ? 0 : curveSize(settings) || Math.max(6, Math.round((settings.notchHeight || 32) / 4));
  const gap = floating ? floatingTopGap(settings.notchTopGap) : 0;
  return {
    width: WINDOW_BOUNDS.WIDTH - 2 * (ear + 16),
    height: WINDOW_BOUNDS.MAX_NOTCH_BOTTOM_Y - gap,
  };
}

export interface LayoutInput {
  mode: NotchMode;
  tall: boolean;
  tucked: boolean;
  isFullscreenHidden: boolean;
  closedContentWidth: number;
  closedRowHeight?: number;
  styledCompactClock: boolean;
  extraClosedHeight: number;
  teleprompterStrip: boolean;
  settings: TonznookSettings;
}

/**
 * Direct port of Poni 1.7.0 `layout()` dimensions across anchored,
 * floating (dynamic island), and line (compact tucked handle) modes.
 */
export function computeNotchLayout(input: LayoutInput): NotchLayout {
  const {
    mode,
    tall,
    tucked,
    isFullscreenHidden,
    closedContentWidth,
    closedRowHeight,
    styledCompactClock,
    extraClosedHeight,
    teleprompterStrip,
    settings,
  } = input;

  const ch = settings.notchHeight || 32;
  const isBento = settings.notchLayout === "bento";
  const openW = isBento
    ? clamp(Math.max(settings.expandedWidth || 680, 704), 520, WINDOW_BOUNDS.MAX_NOTCH_W)
    : clamp(settings.expandedWidth || 680, 420, WINDOW_BOUNDS.MAX_NOTCH_W);
  const posMode = settings.positionMode;
  const isFloating = posMode === "floating";
  const gap = isFloating ? floatingTopGap(settings.notchTopGap) : 0;
  const curve = curveSize(settings);

  if (isFullscreenHidden && mode === "closed") {
    return {
      w: settings.notchWidth,
      h: ch,
      closedH: ch,
      r: Math.min(14, Math.round(ch / 2.6)),
      ear: 0,
      earY: 0,
      gap: 0,
      openW,
      floating: false,
      curveOwn: false,
    };
  }

  if (tucked && mode !== "open") {
    const r = Math.min(14, Math.round(ch / 2.6));
    const ear = curve || Math.max(6, Math.round(ch / 4));
    return {
      w: Math.max(120, Math.min(200, settings.notchWidth)),
      h: ch,
      closedH: ch,
      r,
      ear,
      earY: ear,
      gap: 0,
      openW,
      floating: false,
      curveOwn: curve > 0,
    };
  }

  if (mode === "open") {
    if (isBento) {
      const targetH = Math.max(settings.expandedHeightTall || 268, 256);
      const h = clamp(targetH, 220, WINDOW_BOUNDS.HEIGHT - 44 - gap);
      const r = 26;
      const ear = isFloating ? 0 : Math.max(14, curve || 14);
      const curveOwn = curve > 0 && ear > 0;
      const earY = !curveOwn ? ear : Math.min(ear, h - r);
      return {
        w: openW,
        h,
        closedH: ch,
        r,
        ear,
        earY,
        gap,
        openW,
        floating: isFloating,
        curveOwn,
      };
    }

    const targetH = tall ? settings.expandedHeightTall : settings.expandedHeight;
    // Leave room below for the 2-part floating header dock + drop shadow + haptic bump
    const dockReserved = DOCK_LAYOUT.GAP + DOCK_LAYOUT.HEIGHT;
    const h = clamp(targetH, 140, WINDOW_BOUNDS.HEIGHT - 56 - dockReserved - gap);
    const r = 26;
    const ear = isFloating ? 0 : Math.max(14, curve || 14);
    const curveOwn = curve > 0 && ear > 0;
    const earY = !curveOwn ? ear : Math.min(ear, h - r);
    return {
      w: openW,
      h,
      closedH: ch,
      r,
      ear,
      earY,
      gap,
      openW,
      floating: isFloating,
      curveOwn,
    };
  }

  if (teleprompterStrip) {
    const h = Math.min(180, WINDOW_BOUNDS.HEIGHT - 70 - gap);
    const r = 30;
    const ear = isFloating ? 0 : Math.max(14, curve || 14);
    const curveOwn = curve > 0 && ear > 0;
    const earY = !curveOwn ? ear : Math.min(ear, h - r);
    return {
      w: 500,
      h,
      closedH: ch,
      r,
      ear,
      earY,
      gap,
      openW,
      floating: isFloating,
      curveOwn,
    };
  }

  // Collapsed or Peek
  const maxClosedWidth = styledCompactClock
    ? compactClockBounds(settings).width
    : WINDOW_BOUNDS.MAX_NOTCH_W;
  const baseClosedW = styledCompactClock ? Math.min(settings.notchWidth, maxClosedWidth) : settings.notchWidth;
  const w = Math.max(baseClosedW, Math.min(maxClosedWidth, closedContentWidth));
  const rowH = Math.max(ch, closedRowHeight ?? ch);
  const h = Math.min(
    WINDOW_BOUNDS.MAX_NOTCH_BOTTOM_Y - gap,
    rowH + extraClosedHeight,
  );

  const r = isFloating
    ? Math.round(rowH / 2)
    : Math.min(14, Math.round(ch / 2.6)) + (h > ch ? 6 : 0);
  const ear = isFloating ? 0 : curve || Math.max(6, Math.round(ch / 4));
  const curveOwn = curve > 0 && ear > 0;
  const earY = !curveOwn
    ? ear
    : Math.min(ear, h - r, rowH - Math.min(14, Math.round(ch / 2.6)));

  return {
    w,
    h,
    closedH: rowH,
    r,
    ear,
    earY,
    gap,
    openW,
    floating: isFloating,
    curveOwn,
  };
}

/**
 * Computes the main interactive HitRect inside the native window
 * mirroring poni-frontend layout() + Stage 1 hit_test contract.
 */
export function computeTargetHitRect(
  layout: NotchLayout,
  options: {
    mode: NotchMode;
    tucked: boolean;
    isFullscreenHidden: boolean;
    hasDockZone?: boolean;
    extraRect?: HitRect | null;
    windowWidth?: number;
    windowHeight?: number;
  },
): HitRect {
  const {
    mode,
    tucked,
    isFullscreenHidden,
    extraRect,
    windowWidth = WINDOW_BOUNDS.WIDTH,
    windowHeight = WINDOW_BOUNDS.HEIGHT,
  } = options;

  if (isFullscreenHidden && mode === "closed") {
    return { x: 0, y: 0, w: 0, h: 0 };
  }

  const centerX = windowWidth / 2 + (layout.centerOffset ?? 0);

  let base: HitRect;
  if (tucked && mode !== "open") {
    base = {
      x: Math.round(centerX - layout.w / 2 - 20),
      y: 0,
      w: Math.round(layout.w + 40),
      h: 14,
    };
  } else if (mode === "open") {
    const extraBottom = options.hasDockZone ? 0 : 14;
    base = {
      x: Math.round(centerX - layout.w / 2 - layout.ear),
      y: Math.max(0, Math.round(layout.gap)),
      w: Math.round(layout.w + layout.ear * 2),
      h: Math.round(layout.h + extraBottom),
    };
  } else {
    base = {
      x: Math.round(centerX - layout.w / 2 + 2),
      y: Math.max(0, Math.round(layout.gap)),
      w: Math.round(Math.max(0, layout.w - 4)),
      h: Math.max(10, Math.round(layout.h - 2)),
    };
  }

  if (extraRect && extraRect.w > 0 && extraRect.h > 0) {
    const x1 = Math.max(0, Math.min(base.x, extraRect.x));
    const y1 = Math.max(0, Math.min(base.y, extraRect.y));
    const x2 = Math.min(
      windowWidth,
      Math.max(base.x + base.w, extraRect.x + extraRect.w),
    );
    const y2 = Math.min(
      windowHeight,
      Math.max(base.y + base.h, extraRect.y + extraRect.h),
    );
    return {
      x: Math.round(x1),
      y: Math.round(y1),
      w: Math.round(Math.max(0, x2 - x1)),
      h: Math.round(Math.max(0, y2 - y1)),
    };
  }

  return {
    x: Math.max(0, base.x),
    y: Math.max(0, base.y),
    w: Math.min(windowWidth, Math.max(0, base.w)),
    h: Math.min(windowHeight, Math.max(0, base.h)),
  };
}
