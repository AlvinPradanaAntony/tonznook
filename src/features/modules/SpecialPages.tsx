import { useEffect, useState } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import { DROP_ACTIONS, SNAP_LAYOUTS } from "../../demo/fixtures";
import {
  Bell,
  BellOff,
  Check,
  ChevronLeft,
  Coffee,
  FolderOpen,
  Inbox,
  Link,
  Moon,
  Share2,
  Trash2,
  X,
} from "../../ui/icons";
import { EmptyState, PillButton, ScrollArea } from "../../ui/primitives";

export function NotifsView({ onBack }: { onBack: () => void }) {
  const { data } = useDemoStore();
  const [filterApp, setFilterApp] = useState<string>("all");
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (data.notifs.length === 0) {
      setConfirmClear(false);
      return;
    }
    if (!confirmClear) return;
    const t = window.setTimeout(() => setConfirmClear(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmClear, data.notifs.length]);

  const apps = Array.from(new Set(data.notifs.map((n) => n.app)));
  const visible =
    filterApp === "all"
      ? data.notifs
      : data.notifs.filter((n) => n.app === filterApp);
  const unreadCount = data.notifs.filter((n) => !n.read).length;

  return (
    <div className="h-full flex flex-col gap-1.5 pt-2">
      <div className="h-6 flex items-center justify-between gap-2 flex-none">
        <button
          type="button"
          onClick={onBack}
          className="h-6 px-2 rounded-notch-control flex items-center gap-1.5 text-base font-semibold hover:bg-notch-faint"
        >
          <ChevronLeft className="size-3.5 text-notch-dim" />
          Notifications
        </button>

        <div className="flex items-center gap-1">
          {confirmClear ? (
            <>
              <span className="text-notch-xs font-medium text-notch-dim mr-1 whitespace-nowrap">
                Clear all ({data.notifs.length})?
              </span>
              <PillButton
                variant="ghost"
                onClick={() => setConfirmClear(false)}
              >
                Cancel
              </PillButton>
              <PillButton
                variant="danger"
                className="bg-notch-red! text-white! hover:brightness-110!"
                onClick={() => {
                  demoActions.clearNotifs();
                  setConfirmClear(false);
                }}
              >
                <Trash2 className="size-3" /> Confirm
              </PillButton>
            </>
          ) : (
            <>
              <PillButton
                variant="ghost"
                onClick={() =>
                  demoActions.triggerDemoNotif(
                    "Messages",
                    "Demo Ping",
                    "New message notification preview.",
                  )
                }
              >
                + Demo
              </PillButton>
              <PillButton
                variant="ghost"
                disabled={unreadCount === 0}
                onClick={() => demoActions.markAllNotifsRead()}
              >
                <Check className="size-3" /> Read all
              </PillButton>
              <PillButton
                variant="danger"
                disabled={data.notifs.length === 0}
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 className="size-3" /> Clear
              </PillButton>
            </>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 flex gap-2.5">
        {/* Left Filter & DND Column */}
        <div className="w-[144px] flex-none flex flex-col gap-1">
          <button
            type="button"
            onClick={() => demoActions.toggleDnd()}
            className="flex items-center gap-2 p-1.5 rounded-notch-input bg-notch-faint hover:bg-notch-fg/10 text-left"
          >
            <span
              className={`size-6 rounded-full grid place-items-center flex-none ${
                data.dnd
                  ? "bg-[#a78bfa] text-black"
                  : "bg-notch-fg/10 text-notch-dim"
              }`}
            >
              <Moon className="size-3" />
            </span>
            <span className="min-w-0 leading-tight">
              <b className="block text-notch-xs font-semibold">Do not disturb</b>
              <small className="block text-notch-2xs text-notch-dim">
                {data.dnd ? "On" : "Off"}
              </small>
            </span>
          </button>

          <button
            type="button"
            onClick={() => demoActions.toggleQuietPopups()}
            className="h-6 px-2 rounded-notch-control flex items-center justify-between text-notch-xs text-notch-dim hover:bg-notch-faint hover:text-notch-text"
          >
            <span className="inline-flex items-center gap-1.5">
              <BellOff className="size-3" /> Quiet pop-ups
            </span>
            <span
              className={`size-2 rounded-full ${
                data.quietPopups ? "bg-[#a78bfa]" : "bg-notch-fg/18"
              }`}
            />
          </button>

          <div className="h-px bg-notch-faint my-0.5" />

          <button
            type="button"
            onClick={() => setFilterApp("all")}
            className={`h-8 px-2 rounded-notch-input flex items-center justify-between text-notch-sm ${
              filterApp === "all"
                ? "bg-notch-fg/10 font-semibold"
                : "text-notch-dim hover:bg-notch-faint"
            }`}
          >
            <span>All</span>
            <span className="tabular-nums text-notch-caption">{data.notifs.length}</span>
          </button>

          {apps.map((app) => (
            <button
              key={app}
              type="button"
              onClick={() => setFilterApp(app)}
              className={`h-8 px-2 rounded-notch-input flex items-center justify-between text-notch-sm ${
                filterApp === app
                  ? "bg-notch-fg/10 font-semibold"
                  : "text-notch-dim hover:bg-notch-faint"
              }`}
            >
              <span className="truncate">{app}</span>
              <span className="tabular-nums text-notch-caption">
                {data.notifs.filter((n) => n.app === app).length}
              </span>
            </button>
          ))}
        </div>

        {/* Right List */}
        <ScrollArea className="flex-1 min-w-0 flex flex-col gap-0.5">
          {visible.length === 0 ? (
            <EmptyState
              icon={<Bell className="size-6" />}
              title="No notifications"
              subtitle="All caught up. Trigger a demo ping anytime."
            />
          ) : (
            visible.map((n) => (
              <div
                key={n.id}
                onClick={() => demoActions.markNotifRead(n.id)}
                className="group flex items-start gap-2.5 px-2.5 py-1.5 rounded-notch-input hover:bg-notch-faint cursor-pointer transition-colors"
              >
                <div className="size-7 rounded-notch-control bg-notch-fg/10 grid place-items-center flex-none mt-0.5 text-notch-dim">
                  <Bell className="size-3.5" />
                </div>
                <div className="flex-1 min-w-0 leading-snug">
                  <div className="text-notch-caption text-notch-dim truncate">
                    {n.app}
                  </div>
                  <div className="bidi-plain text-notch-base font-semibold truncate">
                    {n.title}
                  </div>
                  <div className="bidi-plain text-notch-xs text-notch-dim truncate">
                    {n.body}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 flex-none">
                  <span className="text-notch-2xs text-notch-dim tabular-nums">
                    {new Date(n.time).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <div className="relative size-4 grid place-items-center">
                    {!n.read && (
                      <span className="size-1.5 rounded-full bg-notch-blue group-hover:hidden" />
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        demoActions.dismissNotif(n.id);
                      }}
                      title="Remove"
                      className="hidden group-hover:grid size-4 rounded-full bg-notch-fg/15 place-items-center text-notch-dim hover:text-notch-text"
                    >
                      <X className="size-2.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </ScrollArea>
      </div>
    </div>
  );
}

export function SupportView({ onBack }: { onBack: () => void }) {
  return (
    <div className="h-full flex items-center gap-5 pt-2 px-2">
      <div className="h-[172px] w-[172px] flex-none rounded-notch-card bg-notch-card border border-notch-border p-4 flex flex-col items-center justify-center gap-2 text-center">
        <img src="/tonznook.svg" alt="Tonznook" className="size-14" />
        <span className="text-notch-base font-bold">Tonznook Shell</span>
        <span className="text-notch-caption text-notch-dim">
          Stage 2 UI & Parametric Motion
        </span>
      </div>

      <div className="flex-1 min-w-0 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-notch-lg font-bold">
            <Coffee className="size-4 text-notch-orange" />
            Tonznook Desktop Notch
          </div>
          <PillButton onClick={onBack}>Back</PillButton>
        </div>
        <p className="text-notch-base text-notch-dim leading-relaxed">
          MIT-target Tauri v2 + React 19 + Tailwind CSS v4 + Motion shell.
          UI layout, module suite, and 3D buddy architecture adapted from
          Poni 1.7.0 (Alim AJ · Bos Digital) with clean-room parametric SVG
          geometry and target-based hit-testing.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <span className="px-2.5 py-1 rounded-full bg-notch-faint text-notch-xs font-semibold">
            23 Modular Tabs
          </span>
          <span className="px-2.5 py-1 rounded-full bg-notch-faint text-notch-xs font-semibold">
            3 Position Modes
          </span>
          <span className="px-2.5 py-1 rounded-full bg-notch-faint text-notch-xs font-semibold">
            Three.js 3D Buddy
          </span>
        </div>
      </div>
    </div>
  );
}

export function DropView({ onBack }: { onBack: () => void }) {
  const [overId, setOverId] = useState<string | null>(null);

  return (
    <div className="h-full flex flex-col gap-2 pt-2">
      <div className="flex items-center justify-between text-notch-base">
        <span className="font-semibold text-notch-dim">
          Drop Actions Preview (Click any tile to simulate)
        </span>
        <PillButton onClick={onBack}>Done</PillButton>
      </div>
      <div className="flex-1 grid grid-cols-5 gap-2">
        {DROP_ACTIONS.map((act) => (
          <button
            key={act.id}
            type="button"
            onMouseEnter={() => setOverId(act.id)}
            onMouseLeave={() => setOverId(null)}
            onClick={() => {
              if (act.id === "shelf") {
                demoActions.addShelfItem({
                  kind: "file",
                  name: "Dropped-Asset.png",
                  path: "Demo/Dropped-Asset.png",
                  size: 382_000,
                  ext: "png",
                });
              }
              demoActions.showToast(`${act.label} preview`, "File action triggered", act.color);
              onBack();
            }}
            className={`rounded-notch-card border-notch-active border-dashed flex flex-col items-center justify-center gap-1.5 text-notch-sm font-semibold transition-all ${
              overId === act.id
                ? "bg-notch-fg/15 border-notch-accent scale-[1.04] text-notch-text"
                : "bg-notch-card border-notch-fg/18 text-notch-dim"
            }`}
          >
            {act.id === "shelf" ? (
              <Inbox className="size-5" style={{ color: act.color }} />
            ) : act.id === "share" ? (
              <Share2 className="size-5" style={{ color: act.color }} />
            ) : act.id === "trash" ? (
              <Trash2 className="size-5" style={{ color: act.color }} />
            ) : act.id === "openwith" ? (
              <Link className="size-5" style={{ color: act.color }} />
            ) : (
              <FolderOpen className="size-5" style={{ color: act.color }} />
            )}
            <span>{act.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function SnapView({ onBack }: { onBack: () => void }) {
  const [overId, setOverId] = useState<string | null>(null);

  return (
    <div className="h-full flex flex-col gap-2 pt-2">
      <div className="flex items-center justify-between text-notch-base">
        <span className="font-semibold text-notch-dim">
          Window Snap Zones Preview
        </span>
        <PillButton onClick={onBack}>Done</PillButton>
      </div>
      <div className="flex-1 grid grid-cols-6 gap-2 items-center">
        {SNAP_LAYOUTS.map((layout) => {
          const isOver = overId === layout.id;
          return (
            <button
              key={layout.id}
              type="button"
              onMouseEnter={() => setOverId(layout.id)}
              onMouseLeave={() => setOverId(null)}
              onClick={() => {
                demoActions.showToast("Window Snapped", layout.label, "#0a84ff");
                onBack();
              }}
              className={`flex flex-col items-center gap-1.5 p-2 rounded-notch-panel text-notch-caption transition-all ${
                isOver
                  ? "bg-notch-blue/20 text-notch-text scale-105"
                  : "text-notch-dim hover:bg-notch-faint"
              }`}
            >
              <div
                className={`relative w-[72px] h-[44px] rounded-notch-control border-notch-active overflow-hidden ${
                  isOver ? "border-notch-blue" : "border-notch-fg/25"
                }`}
              >
                {layout.rects.map((r, i) => (
                  <div
                    key={i}
                    className={`absolute rounded-[3px] transition-colors ${
                      isOver ? "bg-notch-blue" : "bg-notch-fg/25"
                    }`}
                    style={r}
                  />
                ))}
              </div>
              <span className="font-medium">{layout.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
