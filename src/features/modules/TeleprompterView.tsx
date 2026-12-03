import { useState, useEffect, useRef } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import {
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
} from "../../ui/icons";
import { ScrollArea } from "../../ui/primitives";

export default function TeleprompterView({ onCloseNotch }: ModuleViewProps) {
  const { data } = useDemoStore();
  const tp = data.teleprompter;
  const activeScript =
    tp.scripts.find((s) => s.id === tp.activeId) ?? tp.scripts[0] ?? null;

  const [draggingTxt, setDraggingTxt] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Strip mode auto-scroll preview if user opens the Teleprompter tab while strip is active
  useEffect(() => {
    if (!tp.stripOpen || !tp.stripPlaying) return;
    let raf = 0;
    let last = performance.now();
    const pxPerSec = Math.max(12, tp.speedWpm * 0.35);

    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      if (scrollRef.current) {
        scrollRef.current.scrollTop += pxPerSec * dt;
      }
      raf = window.requestAnimationFrame(step);
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [tp.speedWpm, tp.stripOpen, tp.stripPlaying]);

  const handleTxtDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDraggingTxt(false);
    const file = e.dataTransfer.files?.[0];
    if (!file || !activeScript) return;
    if (!/\.txt$/i.test(file.name) && file.type !== "text/plain") {
      demoActions.showToast("Unsupported file", "Drop a .txt script file", "#ff453a");
      return;
    }
    const text = await file.text();
    demoActions.updateScript(activeScript.id, {
      name: file.name.replace(/\.txt$/i, ""),
      body: text,
    });
    demoActions.showToast("Script imported", file.name, "#30d158");
  };

  if (tp.stripOpen && activeScript) {
    return (
      <div className="h-full flex flex-col gap-2 pt-2">
        <div className="flex items-center justify-between text-notch-xs text-notch-dim">
          <span className="font-semibold text-notch-orange">
            ▸ Live Teleprompter · {tp.speedWpm} WPM
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                demoActions.setTeleStripPlaying(!tp.stripPlaying)
              }
              className="px-2.5 h-6 rounded-full bg-notch-text text-notch-bg font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              {tp.stripPlaying ? (
                <>
                  <Pause className="size-3" /> Pause
                </>
              ) : (
                <>
                  <Play className="size-3" /> Resume
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                if (scrollRef.current) scrollRef.current.scrollTop = 0;
              }}
              className="size-6 rounded-full bg-notch-faint grid place-items-center cursor-pointer"
              title="Restart"
            >
              <RotateCcw className="size-3" />
            </button>
            <button
              type="button"
              onClick={() => demoActions.setTeleStripOpen(false)}
              className="px-2.5 h-6 rounded-full bg-notch-faint font-semibold cursor-pointer"
            >
              Edit
            </button>
          </div>
        </div>

        <div
          ref={scrollRef}
          className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-6 py-4 text-center space-y-2 rounded-notch-card bg-notch-card"
        >
          {activeScript.body.split("\n").map((line, idx) => {
            const isCue = /^\[.*\]$/.test(line.trim());
            return (
              <p
                key={idx}
                className={`bidi-plain font-semibold leading-snug ${
                  isCue
                    ? "text-notch-orange text-base"
                    : "text-notch-text"
                }`}
                style={isCue ? undefined : { fontSize: tp.fontSize }}
              >
                {line || "\u00A0"}
              </p>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className="h-full flex gap-2.5 pt-2"
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingTxt(true);
      }}
      onDragLeave={() => setDraggingTxt(false)}
      onDrop={(e) => void handleTxtDrop(e)}
    >
      {/* Scripts List */}
      <div className="w-[158px] flex-none flex flex-col gap-1.5 min-h-0">
        <button
          type="button"
          onClick={() => demoActions.addScript()}
          className="h-8 rounded-full bg-notch-faint hover:bg-notch-fg/15 text-notch-sm font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Plus className="size-3" /> New script
        </button>

        <ScrollArea className="flex-1 min-h-0 flex flex-col gap-0.5">
          {tp.scripts.map((sc) => {
            const on = sc.id === activeScript?.id;
            return (
              <div
                key={sc.id}
                onClick={() => demoActions.selectScript(sc.id)}
                className={`group flex items-center justify-between px-2.5 py-1.5 rounded-notch-input cursor-pointer ${
                  on
                    ? "bg-notch-fg/15"
                    : "hover:bg-notch-faint"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <b className="bidi-plain block text-notch-sm font-semibold truncate">
                    {sc.name}
                  </b>
                  <small className="block text-notch-2xs text-notch-dim tabular-nums">
                    {sc.body.trim().split(/\s+/).filter(Boolean).length} words
                  </small>
                </div>
                {tp.scripts.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      demoActions.deleteScript(sc.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 size-5 rounded grid place-items-center text-notch-dim hover:text-notch-red cursor-pointer"
                  >
                    <Trash2 className="size-3" />
                  </button>
                )}
              </div>
            );
          })}
        </ScrollArea>
      </div>

      {/* Script Editor + Controls */}
      {activeScript && (
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <div
            className={`flex-1 min-h-0 rounded-notch-card bg-notch-card p-2.5 flex flex-col gap-1 transition-all ${
              draggingTxt ? "ring-2 ring-notch-orange" : ""
            }`}
          >
            <input
              type="text"
              value={activeScript.name}
              onChange={(e) =>
                demoActions.updateScript(activeScript.id, {
                  name: e.target.value,
                })
              }
              className="bidi-plain bg-transparent text-base font-bold outline-none"
            />
            <textarea
              value={activeScript.body}
              onChange={(e) =>
                demoActions.updateScript(activeScript.id, {
                  body: e.target.value,
                })
              }
              placeholder="Write or paste your script, or drop a .txt file here. Lines in [brackets] are cues."
              className="bidi-plain flex-1 resize-none bg-transparent outline-none text-notch-base leading-relaxed thin-scrollbar"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="h-8 px-2 rounded-full bg-notch-faint inline-flex items-center gap-1 text-notch-xs font-semibold">
              <span className="text-notch-dim">Speed</span>
              <button
                type="button"
                onClick={() =>
                  demoActions.updateTeleConfig({
                    speedWpm: Math.max(60, tp.speedWpm - 15),
                  })
                }
                className="size-4 rounded-full grid place-items-center hover:bg-notch-fg/10 cursor-pointer"
              >
                <Minus className="size-2.5" />
              </button>
              <b className="tabular-nums w-7 text-center">{tp.speedWpm}</b>
              <button
                type="button"
                onClick={() =>
                  demoActions.updateTeleConfig({
                    speedWpm: Math.min(280, tp.speedWpm + 15),
                  })
                }
                className="size-4 rounded-full grid place-items-center hover:bg-notch-fg/10 cursor-pointer"
              >
                <Plus className="size-2.5" />
              </button>
            </div>

            <div className="h-8 px-2 rounded-full bg-notch-faint inline-flex items-center gap-1 text-notch-xs font-semibold">
              <span className="text-notch-dim">Size</span>
              <button
                type="button"
                onClick={() =>
                  demoActions.updateTeleConfig({
                    fontSize: Math.max(14, tp.fontSize - 2),
                  })
                }
                className="size-4 rounded-full grid place-items-center hover:bg-notch-fg/10 cursor-pointer"
              >
                <Minus className="size-2.5" />
              </button>
              <b className="tabular-nums w-5 text-center">{tp.fontSize}</b>
              <button
                type="button"
                onClick={() =>
                  demoActions.updateTeleConfig({
                    fontSize: Math.min(34, tp.fontSize + 2),
                  })
                }
                className="size-4 rounded-full grid place-items-center hover:bg-notch-fg/10 cursor-pointer"
              >
                <Plus className="size-2.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                demoActions.updateTeleConfig({
                  countdownSec: tp.countdownSec > 0 ? 0 : 3,
                })
              }
              title="Toggle 3-second countdown before scrolling"
              className={`h-8 px-2.5 rounded-full text-notch-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                tp.countdownSec > 0
                  ? "bg-notch-orange/18 text-notch-orange"
                  : "bg-notch-faint text-notch-dim"
              }`}
            >
              <Timer className="size-3" />
              <span>{tp.countdownSec > 0 ? `${tp.countdownSec}s` : "Off"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                demoActions.setTeleStripOpen(true);
                onCloseNotch();
              }}
              className="ml-auto h-8.5 px-3.5 rounded-full bg-notch-text text-notch-bg text-notch-sm font-bold inline-flex items-center gap-1.5 active:scale-95 transition cursor-pointer"
            >
              <Play className="size-3 fill-current" /> Start
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
