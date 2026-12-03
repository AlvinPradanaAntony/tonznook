import { useState } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import {
  Copy,
  File,
  Inbox,
  Link,
  Pin,
  Plus,
  Share2,
  Smartphone,
  Trash2,
  X,
} from "../../ui/icons";
import { PillButton } from "../../ui/primitives";

type ShelfTab = "files" | "clip" | "phone";

function SampleQrSvg() {
  const cells: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 25 * 25; i++) {
    const x = i % 25;
    const y = Math.floor(i / 25);
    const inFinder = (ox: number, oy: number) =>
      x >= ox &&
      x < ox + 7 &&
      y >= oy &&
      y < oy + 7 &&
      (x === ox ||
        x === ox + 6 ||
        y === oy ||
        y === oy + 6 ||
        (x >= ox + 2 && x <= ox + 4 && y >= oy + 2 && y <= oy + 4));
    if (
      inFinder(0, 0) ||
      inFinder(18, 0) ||
      inFinder(0, 18) ||
      (x > 7 && y > 7 && (x * y + x + y) % 3 === 0)
    ) {
      cells.push({ x, y });
    }
  }
  return (
    <svg viewBox="0 0 29 29" className="size-full">
      <rect width="29" height="29" fill="#ffffff" />
      <g fill="#000000">
        {cells.map((c, idx) => (
          <rect key={idx} x={c.x + 2} y={c.y + 2} width="1" height="1" />
        ))}
      </g>
    </svg>
  );
}

export default function ShelfView(_props: ModuleViewProps) {
  const { data } = useDemoStore();
  const [view, setView] = useState<ShelfTab>("files");

  return (
    <div className="h-full flex gap-3 pt-2.5">
      {/* Main Content */}
      <div className="flex-1 min-w-0 flex">
        {view === "files" && (
          data.shelf.length === 0 ? (
            <div className="flex-1 rounded-notch-card border-notch-active border-dashed border-notch-fg/18 flex flex-col items-center justify-center gap-1 text-notch-dim">
              <Inbox className="size-6 mb-1" />
              <div className="text-base font-semibold text-notch-text">
                Drop files here
              </div>
              <div className="text-notch-xs">
                Keep files handy, or click + to add a demo file
              </div>
            </div>
          ) : (
            <div className="flex-1 flex gap-2 overflow-x-auto thin-scrollbar items-stretch pb-1">
              {data.shelf.map((item) => (
                <div
                  key={item.id}
                  onClick={() =>
                    demoActions.showToast("Shelf item", item.name, "#0a84ff")
                  }
                  className="group relative w-[92px] flex-none rounded-notch-panel p-2 flex flex-col items-center justify-center gap-1.5 hover:bg-notch-faint cursor-pointer transition-colors"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      demoActions.removeShelfItem(item.id);
                    }}
                    className="hidden group-hover:grid absolute top-1 right-1 size-5.5 rounded-full bg-notch-muted-surface text-white place-items-center"
                  >
                    <X className="size-2.5" />
                  </button>
                  <div className="size-[50px] rounded-notch-input bg-notch-faint grid place-items-center overflow-hidden text-notch-dim">
                    {item.thumb ? (
                      <img
                        src={item.thumb}
                        alt={item.name}
                        className="size-full object-cover"
                      />
                    ) : item.kind === "link" ? (
                      <Link className="size-6 text-notch-blue" />
                    ) : (
                      <File className="size-6" />
                    )}
                  </div>
                  <span className="bidi-plain text-notch-xs text-center leading-tight line-clamp-2 wrap-break-word">
                    {item.name}
                  </span>
                </div>
              ))}
            </div>
          )
        )}

        {view === "clip" && (
          data.clips.length === 0 ? (
            <div className="flex-1 rounded-notch-card border-notch-active border-dashed border-notch-fg/18 flex flex-col items-center justify-center gap-1 text-notch-dim">
              <Copy className="size-6 mb-1" />
              <div className="text-base font-semibold text-notch-text">
                Nothing copied yet
              </div>
              <div className="text-notch-xs">
                Texts, links, colors and images you copy appear here
              </div>
            </div>
          ) : (
            <div className="flex-1 flex gap-2 overflow-x-auto thin-scrollbar items-stretch pb-1">
              {data.clips.map((clip) => (
                <div
                  key={clip.id}
                  onClick={() => {
                    if (clip.text) {
                      void navigator.clipboard?.writeText(clip.text);
                    }
                    demoActions.showToast("Copied", "Restored to clipboard", "#30d158");
                  }}
                  className="group relative w-[126px] flex-none rounded-notch-panel bg-notch-card hover:bg-notch-fg/10 p-2 flex flex-col justify-between cursor-pointer overflow-hidden transition-colors"
                >
                  <div className="hidden group-hover:flex absolute top-1 right-1 gap-1 z-10">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        demoActions.toggleClipPin(clip.id);
                      }}
                      className={`size-5 rounded-full grid place-items-center ${
                        clip.pinned
                          ? "bg-notch-orange text-black"
                          : "bg-notch-muted-surface text-white"
                      }`}
                    >
                      <Pin className="size-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        demoActions.removeClip(clip.id);
                      }}
                      className="size-5 rounded-full bg-notch-muted-surface text-white grid place-items-center"
                    >
                      <X className="size-2.5" />
                    </button>
                  </div>

                  {clip.kind === "image" && clip.image ? (
                    <img
                      src={clip.image}
                      alt=""
                      className="w-full h-[84px] object-cover rounded-notch-control"
                    />
                  ) : clip.kind === "color" ? (
                    <div className="flex items-center gap-1.5 text-notch-base font-semibold">
                      <span
                        className="size-4 rounded-notch-micro border border-white/25"
                        style={{ backgroundColor: clip.text }}
                      />
                      <span>{clip.text}</span>
                    </div>
                  ) : (
                    <div
                      className={`text-notch-xs leading-snug line-clamp-4 wrap-break-word ${
                        clip.kind === "link" ? "text-notch-blue" : ""
                      }`}
                    >
                      {clip.text}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-notch-micro text-notch-dim pt-1">
                    <span>{clip.pinned ? "Pinned" : clip.kind}</span>
                    <span className="tabular-nums">
                      {Math.max(1, Math.round((Date.now() - clip.at) / 60_000))}m
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {view === "phone" && (
          <div className="flex-1 flex items-center gap-3.5 px-1">
            {data.phoneShare.on ? (
              <>
                <div className="size-[116px] flex-none rounded-notch-panel bg-white p-1.5">
                  <SampleQrSvg />
                </div>
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  <div className="flex items-center gap-2 text-base font-bold">
                    Phone Share
                    <span className="px-2 py-0.5 rounded-full bg-notch-green/20 text-notch-green text-notch-2xs">
                      Ready
                    </span>
                  </div>
                  <p className="text-notch-xs text-notch-dim">
                    Scan with your phone camera on the same Wi-Fi to exchange
                    files with {data.phoneShare.folder}.
                  </p>
                  <div className="text-notch-2xs text-notch-dim font-mono truncate">
                    {data.phoneShare.url}
                  </div>
                  <div className="pt-1">
                    <PillButton
                      variant="danger"
                      onClick={() => demoActions.togglePhoneShare()}
                    >
                      Stop sharing
                    </PillButton>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 self-stretch rounded-notch-card border-notch-active border-dashed border-notch-fg/18 flex flex-col items-center justify-center gap-1.5 text-center px-4">
                <Smartphone className="size-5" />
                <div className="text-base font-semibold">
                  Share with your phone
                </div>
                <div className="text-notch-xs text-notch-dim">
                  Start local QR transfer (demo simulation)
                </div>
                <PillButton
                  variant="primary"
                  onClick={() => demoActions.togglePhoneShare()}
                >
                  Start QR Share
                </PillButton>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Control Rail */}
      <div className="w-[106px] flex-none flex flex-col gap-2">
        <div className="flex items-center gap-1">
          <div className="flex-1 flex gap-0.5 p-0.5 rounded-notch-input bg-notch-faint">
            <button
              type="button"
              onClick={() => setView("files")}
              title="Files"
              className={`flex-1 h-7 rounded-notch-control grid place-items-center ${
                view === "files"
                  ? "bg-notch-fg/15 text-notch-text"
                  : "text-notch-dim"
              }`}
            >
              <Inbox className="size-3" />
            </button>
            <button
              type="button"
              onClick={() => setView("clip")}
              title="Clipboard"
              className={`flex-1 h-7 rounded-notch-control grid place-items-center ${
                view === "clip"
                  ? "bg-notch-fg/15 text-notch-text"
                  : "text-notch-dim"
              }`}
            >
              <Copy className="size-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setView(view === "phone" ? "files" : "phone")}
            title="Phone QR Share"
            className={`relative w-[28px] h-8 rounded-notch-input grid place-items-center ${
              view === "phone"
                ? "bg-notch-fg/15 text-notch-text"
                : "bg-notch-faint text-notch-dim hover:text-notch-text"
            }`}
          >
            <Smartphone className="size-3.5" />
            {data.phoneShare.on && (
              <span className="absolute top-1 right-1 size-1.5 rounded-full bg-notch-green" />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            demoActions.showToast("Share", "Simulated Windows Share sheet", "#0a84ff")
          }
          className="flex-1 rounded-notch-card bg-notch-blue/12 border-notch-active border-dashed border-notch-blue/50 text-notch-blue flex flex-col items-center justify-center gap-1 text-notch-sm font-semibold hover:bg-notch-blue/20 transition-colors"
        >
          <Share2 className="size-4" />
          <span>Share</span>
        </button>

        <div className="flex gap-1.5">
          {view !== "clip" ? (
            <>
              <button
                type="button"
                onClick={() =>
                  demoActions.addShelfItem({
                    kind: "file",
                    name: `Brief-${data.shelf.length + 1}.pdf`,
                    path: "Demo/Brief.pdf",
                    size: 128_000,
                    ext: "pdf",
                  })
                }
                title="Add demo file"
                className="flex-1 h-8 rounded-notch-input bg-notch-faint hover:bg-notch-fg/15 grid place-items-center text-notch-dim hover:text-notch-text"
              >
                <Plus className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => demoActions.clearShelf()}
                title="Clear shelf"
                className="flex-1 h-8 rounded-notch-input bg-notch-faint hover:bg-notch-fg/15 grid place-items-center text-notch-dim hover:text-notch-red"
              >
                <Trash2 className="size-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => demoActions.clearClips()}
              title="Clear unpinned clips"
              className="flex-1 h-8 rounded-notch-input bg-notch-faint hover:bg-notch-fg/15 grid place-items-center text-notch-dim hover:text-notch-red"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
