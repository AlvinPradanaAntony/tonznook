export interface LyricPiece {
  text: string;
  roman: string;
}

export type LyricSource = "lrclib" | "kugou" | "netease";
export const LYRIC_SOURCES: readonly LyricSource[] = ["lrclib", "kugou", "netease"];
export const LYRIC_SOURCE_DETAILS = {
  lrclib: { name: "LRCLIB", url: "https://lrclib.net/" },
  kugou: { name: "Kugou", url: "https://www.kugou.com/" },
  netease: { name: "NetEase", url: "https://music.163.com/" },
} satisfies Record<LyricSource, { name: string; url: string }>;

export interface LyricLine {
  id: number;
  text: string;
  timeMs?: number | null;
  pieces?: readonly LyricPiece[];
}

export interface LyricDocument {
  source?: LyricSource | null;
  kind: "synced" | "plain" | "instrumental" | "missing" | "unavailable";
  lines: LyricLine[];
  retryAfterMs?: number;
}

export function readings(line: LyricLine | null | undefined, enabled: boolean) {
  const pieces = enabled ? line?.pieces : undefined;
  return pieces?.some((piece) => piece.roman) &&
    pieces.map(({ text }) => text).join("") === line?.text
    ? pieces
    : undefined;
}

export function activeLineIndex(lines: readonly LyricLine[], positionMs: number) {
  if (lines[0]?.timeMs == null) return -1;
  let low = 0;
  let high = lines.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if ((lines[mid].timeMs ?? Infinity) <= positionMs) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

// Adapted from Oyenza Studio (MIT), crates/poni/src/pill/lyric.rs.
export const LYRIC_LEAD_MS = 120;
export const LYRIC_BREAK_MS = 3000;

function hasTimedWords(line: LyricLine) {
  return line.timeMs != null && line.text.trim().length > 0;
}

export function compactLyricSpot(lines: readonly LyricLine[], positionMs: number) {
  const first = lines.findIndex(hasTimedWords);
  if (first < 0) return null;

  const row = activeLineIndex(lines, positionMs);
  if (row < first && (lines[first].timeMs ?? Infinity) >= LYRIC_BREAK_MS) return null;

  let index = Math.max(first, row);
  while (index > first && !hasTimedWords(lines[index])) index--;

  const following = lines[index + 1];
  let nextMs = following?.timeMs ?? null;
  if (following && nextMs !== null && !hasTimedWords(following)) {
    for (let next = index + 2; next < lines.length; next++) {
      const line = lines[next];
      if (!hasTimedWords(line)) continue;
      // The reference compares timestamps in seconds, including at the gap boundary.
      if (line.timeMs != null && line.timeMs / 1000 - nextMs / 1000 < LYRIC_BREAK_MS / 1000) {
        nextMs = line.timeMs;
      }
      break;
    }
  }

  // A long or trailing blank still ends the current line at its first timestamp.
  return nextMs !== null && positionMs >= nextMs ? null : { index, nextMs };
}

// Adapted from Oyenza Studio (MIT), poni-core/src/timeline.rs.
export function stepLyricClock(previous: { at: number; position: number }, at: number, position: number, playing: boolean, rate: number) {
  const elapsed = at / 1000 - previous.at / 1000;
  const last = previous.position / 1000;
  if (!playing || !Number.isFinite(position) || !Number.isFinite(last) || elapsed < 0 || elapsed > 0.5) return { at, position };
  const predicted = last + elapsed * (Number.isFinite(rate) && rate > 0 ? rate : 1);
  const error = position / 1000 - predicted;
  if (Math.abs(error) > 1) return { at, position };
  return { at, position: Math.max(last, predicted + error * (1 - Math.exp(-elapsed / 0.6))) * 1000 };
}
