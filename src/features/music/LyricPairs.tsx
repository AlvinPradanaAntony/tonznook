import type { ReactNode } from "react";
import type { LyricPiece } from "./lyrics";

export function LyricPairs({
  pieces,
  wrap = false,
  readingSize = "0.75em",
  paint,
}: {
  pieces: readonly LyricPiece[];
  wrap?: boolean;
  readingSize?: number | string;
  paint?: (text: string, index: number) => ReactNode;
}) {
  return (
    <span
      className={wrap ? "inline-flex flex-wrap justify-center" : "inline-flex"}
      style={{ direction: "ltr", rowGap: "0.2em", verticalAlign: "middle" }}
    >
      {pieces.map(({ text, roman }, index) => (
        <span
          key={index}
          className="inline-grid justify-items-center whitespace-pre"
          style={{ lineHeight: 1.2 }}
        >
          <span dir="auto">{paint?.(text, index) ?? text}</span>
          <span
            className="lyric-reading"
            style={{
              fontSize: readingSize,
              fontWeight: 500,
              color: "var(--notch-dim)",
              minHeight: "1.2em",
            }}
          >
            {roman}
          </span>
        </span>
      ))}
    </span>
  );
}
