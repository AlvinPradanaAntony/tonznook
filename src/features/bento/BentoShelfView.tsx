import { useMemo, useState } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import {
  Copy,
  File,
  Inbox,
  Link,
  Pin,
  Plus,
  Search,
  Smartphone,
  X,
} from "../../ui/icons";
import { BentoCard } from "./bentoShared";

type ShelfFilter = "all" | "text" | "links" | "images" | "files" | "colors" | "code";

const FILTERS: ReadonlyArray<{ id: ShelfFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "text", label: "Text" },
  { id: "links", label: "Links" },
  { id: "images", label: "Images" },
  { id: "files", label: "Files" },
  { id: "colors", label: "Colors" },
  { id: "code", label: "Code" },
];

type UnifiedItem =
  | {
      key: string;
      source: "shelf";
      id: string;
      category: ShelfFilter;
      title: string;
      subtitle: string;
      thumb?: string;
      kind: "file" | "link";
    }
  | {
      key: string;
      source: "clip";
      id: string;
      category: ShelfFilter;
      title: string;
      subtitle: string;
      image?: string;
      pinned?: boolean;
      kind: "text" | "link" | "image" | "color";
    };

function looksLikeCode(text: string): boolean {
  return /[{};=>]|const |let |function |import |<\/?[a-z]+>/i.test(text);
}

export function BentoShelfView({
  onOpenFullShelf,
}: {
  onOpenFullShelf: () => void;
}) {
  const { data } = useDemoStore();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ShelfFilter>("all");

  const items = useMemo<UnifiedItem[]>(() => {
    const out: UnifiedItem[] = [];
    for (const s of data.shelf) {
      out.push({
        key: `s-${s.id}`,
        source: "shelf",
        id: s.id,
        category: s.kind === "link" ? "links" : "files",
        title: s.name,
        subtitle: s.ext ? s.ext.toUpperCase() : s.kind,
        thumb: s.thumb,
        kind: s.kind,
      });
    }
    for (const c of data.clips) {
      const cat: ShelfFilter =
        c.kind === "image"
          ? "images"
          : c.kind === "link"
            ? "links"
            : c.kind === "color"
              ? "colors"
              : c.text && looksLikeCode(c.text)
                ? "code"
                : "text";
      out.push({
        key: `c-${c.id}`,
        source: "clip",
        id: c.id,
        category: cat,
        title: c.text || (c.kind === "image" ? "Image clip" : "Clipboard item"),
        subtitle: c.pinned ? "Pinned" : c.kind,
        image: c.image,
        pinned: c.pinned,
        kind: c.kind,
      });
    }
    const q = query.trim().toLowerCase();
    return out.filter((it) => {
      if (filter !== "all" && it.category !== filter) return false;
      if (q && !it.title.toLowerCase().includes(q) && !it.subtitle.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data.clips, data.shelf, filter, query]);

  const canClear = items.some((item) => item.source === "shelf" || !item.pinned);

  const handleClear = () => {
    const shelfIds = new Set<string>();
    const clipIds = new Set<string>();
    for (const item of items) {
      if (item.source === "shelf") shelfIds.add(item.id);
      else if (!item.pinned) clipIds.add(item.id);
    }
    demoActions.clearShelfSelection(shelfIds, clipIds);
    demoActions.showToast("Shelf cleared", "Matching items removed");
  };

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Top Search & Filter Pills */}
      <div className="flex items-center gap-1.5 flex-none">
        <div className="relative flex-1 min-w-[110px]">
          <Search className="size-3.5 text-notch-dim absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="w-full h-8 pl-7 pr-2.5 rounded-full bg-notch-card border border-notch-border focus:border-notch-blue text-notch-xs text-notch-text placeholder:text-notch-dim outline-none transition-colors"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`h-8 px-2.5 rounded-full text-notch-caption font-semibold border transition-colors whitespace-nowrap ${
                  active
                    ? "bg-notch-blue/22 border-notch-blue text-notch-text"
                    : "bg-notch-card border-notch-border text-notch-dim hover:text-notch-text"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() =>
            demoActions.addShelfItem({
              kind: "file",
              name: `Asset-${data.shelf.length + 1}.pdf`,
              path: "Demo/Asset.pdf",
              size: 142_000,
              ext: "pdf",
            })
          }
          title="Add demo file"
          className="size-8 rounded-full bg-notch-card border border-notch-border hover:bg-notch-faint grid place-items-center text-notch-dim hover:text-notch-text flex-none"
        >
          <Plus className="size-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenFullShelf}
          title="Open Phone QR Share & Full Shelf"
          className="size-8 rounded-full bg-notch-card border border-notch-border hover:bg-notch-faint grid place-items-center text-notch-dim hover:text-notch-text flex-none"
        >
          <Smartphone className="size-3.5" />
        </button>

        <button
          type="button"
          onClick={handleClear}
          disabled={!canClear}
          className="h-8 px-2.5 rounded-full bg-notch-card border border-notch-border enabled:hover:bg-notch-red/15 enabled:hover:text-notch-red disabled:opacity-50 text-notch-caption font-semibold transition-colors flex-none"
        >
          Clear
        </button>
      </div>

      {/* Main Drop Zone / Unified Grid */}
      <BentoCard className="flex-1 min-h-0 p-2.5 flex flex-col">
        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 text-notch-dim">
            <Inbox className="size-7 opacity-60 mb-1" />
            <div className="text-base font-semibold text-notch-text">
              Drop files, links or text here
            </div>
            <div className="text-notch-xs">
              Onto the top of the screen, anytime
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-5 gap-2 overflow-y-auto thin-scrollbar content-start pr-0.5">
            {items.map((it) => (
              <div
                key={it.key}
                onClick={() => {
                  if (it.source === "clip" && it.title) {
                    void navigator.clipboard?.writeText(it.title);
                    demoActions.showToast("Copied", "Restored to clipboard", "#30d158");
                  } else {
                    demoActions.showToast("Shelf item", it.title, "#0a84ff");
                  }
                }}
                className="group relative h-[96px] rounded-notch-panel bg-notch-fg/5 border border-notch-fg/8 hover:bg-notch-fg/10 p-2 flex flex-col justify-between cursor-pointer transition-colors"
              >
                <div className="hidden group-hover:flex absolute top-1 right-1 gap-1 z-10">
                  {it.source === "clip" && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        demoActions.toggleClipPin(it.id);
                      }}
                      className={`size-4 rounded-full grid place-items-center ${
                        it.pinned
                          ? "bg-notch-orange text-black"
                          : "bg-notch-fg/18 text-notch-text"
                      }`}
                    >
                      <Pin className="size-2.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (it.source === "shelf") {
                        demoActions.removeShelfItem(it.id);
                      } else {
                        demoActions.removeClip(it.id);
                      }
                    }}
                    className="size-4 rounded-full bg-notch-fg/18 text-notch-text grid place-items-center hover:bg-notch-red hover:text-white"
                  >
                    <X className="size-2.5" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden">
                  {it.source === "shelf" ? (
                    it.thumb ? (
                      <img
                        src={it.thumb}
                        alt={it.title}
                        className="size-10 rounded-notch-input object-cover"
                      />
                    ) : it.kind === "link" ? (
                      <Link className="size-5 text-notch-blue" />
                    ) : (
                      <File className="size-5 text-notch-dim" />
                    )
                  ) : it.kind === "image" && it.image ? (
                    <img
                      src={it.image}
                      alt=""
                      className="w-full h-11 rounded-notch-control object-cover"
                    />
                  ) : it.kind === "color" ? (
                    <div className="flex items-center gap-1.5">
                      <span
                        className="size-5 rounded-notch-control border border-white/25"
                        style={{ backgroundColor: it.title }}
                      />
                    </div>
                  ) : (
                    <div className="w-full text-notch-caption leading-snug line-clamp-3 wrap-break-word text-left">
                      {it.title}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-1 pt-1">
                  <span className="bidi-plain text-notch-2xs font-medium truncate">
                    {it.source === "clip" && it.kind !== "color" && it.kind !== "image"
                      ? it.subtitle
                      : it.title}
                  </span>
                  {it.source === "clip" && (
                    <Copy className="size-2.5 text-notch-dim flex-none" />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </BentoCard>
    </div>
  );
}
