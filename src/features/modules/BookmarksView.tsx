import { useMemo, useState } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { DemoBookmark } from "../../demo/fixtures";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { openExternal } from "../../platform/windowBridge";
import {
  Bookmark,
  Copy,
  ExternalLink,
  Link,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "../../ui/icons";
import { Field, PillButton, ScrollArea } from "../../ui/primitives";

const UNSORTED_KEY = "__UNSORTED__";

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//i, "");
  }
}

export default function BookmarksView({ onCloseNotch }: ModuleViewProps) {
  const { data } = useDemoStore();
  const [urlDraft, setUrlDraft] = useState("");
  const [titleDraft, setTitleDraft] = useState("");
  const [catDraft, setCatDraft] = useState(
    () => data.bookmarks.cats[0] ?? "",
  );
  const [activeCat, setActiveCat] = useState<string>("ALL");
  const [query, setQuery] = useState("");

  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatInput, setNewCatInput] = useState("");
  const [renamingCat, setRenamingCat] = useState<string | null>(null);
  const [renameCatDraft, setRenameCatDraft] = useState("");

  const [editingBm, setEditingBm] = useState<DemoBookmark | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editCat, setEditCat] = useState("");

  // Unsaved URL from clipboard history (matches Poni clipboard link offer)
  const clipOffer = useMemo(() => {
    const savedKeys = new Set(
      data.bookmarks.items.map((b) =>
        b.url.trim().replace(/\/+$/, "").toLowerCase(),
      ),
    );
    const linkClip = data.clips.find(
      (c) =>
        c.kind === "link" &&
        c.text &&
        /^https?:\/\//i.test(c.text.trim()) &&
        !savedKeys.has(c.text.trim().replace(/\/+$/, "").toLowerCase()),
    );
    return linkClip?.text?.trim() ?? null;
  }, [data.bookmarks.items, data.clips]);

  const unsortedCount = useMemo(
    () => data.bookmarks.items.filter((b) => !b.cat).length,
    [data.bookmarks.items],
  );

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.bookmarks.items.filter((b) => {
      if (activeCat === UNSORTED_KEY && b.cat) return false;
      if (activeCat !== "ALL" && activeCat !== UNSORTED_KEY && b.cat !== activeCat) {
        return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.url.toLowerCase().includes(q) ||
        b.cat.toLowerCase().includes(q)
      );
    });
  }, [activeCat, data.bookmarks.items, query]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlDraft.trim()) return;
    const targetCat =
      catDraft ||
      (activeCat !== "ALL" && activeCat !== UNSORTED_KEY ? activeCat : "");
    const res = demoActions.addBookmark(urlDraft, titleDraft, targetCat);
    if (!res.ok) {
      demoActions.showToast("Invalid URL", "Enter a valid web address", "#ff453a");
      return;
    }
    if (res.existed) {
      demoActions.showToast("Already saved", hostOf(res.item.url), "#ff9f0a");
    }
    setUrlDraft("");
    setTitleDraft("");
  };

  const openEditor = (b: DemoBookmark) => {
    setEditingBm(b);
    setEditTitle(b.title);
    setEditUrl(b.url);
    setEditCat(b.cat || "");
  };

  const saveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBm) return;
    demoActions.updateBookmark(editingBm.id, {
      title: editTitle,
      url: editUrl,
      cat: editCat,
    });
    setEditingBm(null);
  };

  const openBookmark = (b: DemoBookmark, keepOpen: boolean) => {
    void openExternal(b.url);
    if (!keepOpen) onCloseNotch();
  };

  return (
    <div className="h-full flex flex-col gap-2 pt-2 relative">
      {/* Add Link Row */}
      <form onSubmit={handleAdd} className="flex items-center gap-1.5 flex-none">
        <Field
          value={urlDraft}
          onChange={(e) => setUrlDraft(e.target.value)}
          placeholder="Paste a link to save it"
          className="flex-1 min-w-0 h-7"
        />
        <Field
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          placeholder="Title (optional)"
          className="w-28 h-7"
        />
        <select
          value={catDraft}
          onChange={(e) => setCatDraft(e.target.value)}
          className="h-7 px-2 rounded-notch-input bg-notch-faint text-notch-xs font-semibold outline-none"
        >
          <option value="" className="text-black">
            No category
          </option>
          {data.bookmarks.cats.map((c) => (
            <option key={c} value={c} className="text-black">
              {c}
            </option>
          ))}
        </select>
        <PillButton type="submit" variant="primary" disabled={!urlDraft.trim()}>
          <Plus className="size-3" /> Save
        </PillButton>
        {clipOffer && (
          <PillButton
            onClick={() => {
              const targetCat =
                activeCat !== "ALL" && activeCat !== UNSORTED_KEY
                  ? activeCat
                  : catDraft;
              demoActions.addBookmark(clipOffer, "", targetCat);
            }}
            title={`Save clipboard link: ${clipOffer}`}
            className="text-notch-blue"
          >
            <Copy className="size-3" /> {hostOf(clipOffer)}
          </PillButton>
        )}
      </form>

      {/* Category Chips + Search */}
      <div className="flex items-center gap-2 flex-none">
        <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveCat("ALL")}
            className={`h-6 px-2.5 rounded-full text-notch-xs font-semibold whitespace-nowrap cursor-pointer ${
              activeCat === "ALL"
                ? "bg-notch-blue text-white"
                : "bg-notch-faint text-notch-dim hover:text-notch-text"
            }`}
          >
            All ({data.bookmarks.items.length})
          </button>
          {data.bookmarks.cats.map((c) => {
            const cnt = data.bookmarks.items.filter((b) => b.cat === c).length;
            if (renamingCat === c) {
              return (
                <input
                  key={c}
                  autoFocus
                  value={renameCatDraft}
                  maxLength={40}
                  onChange={(e) => setRenameCatDraft(e.target.value)}
                  onBlur={() => {
                    demoActions.renameBookmarkCat(c, renameCatDraft);
                    if (activeCat === c && renameCatDraft.trim()) {
                      setActiveCat(renameCatDraft.trim());
                    }
                    setRenamingCat(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      demoActions.renameBookmarkCat(c, renameCatDraft);
                      if (activeCat === c && renameCatDraft.trim()) {
                        setActiveCat(renameCatDraft.trim());
                      }
                      setRenamingCat(null);
                    } else if (e.key === "Escape") {
                      e.stopPropagation();
                      setRenamingCat(null);
                    }
                  }}
                  className="h-6 w-24 px-2 rounded-full bg-notch-fg/15 text-notch-xs font-semibold outline-none"
                />
              );
            }
            return (
              <div key={c} className="group/cat inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setActiveCat(c)}
                  onDoubleClick={() => {
                    setRenamingCat(c);
                    setRenameCatDraft(c);
                  }}
                  title="Click to filter · Double-click to rename"
                  className={`h-6 px-2.5 rounded-full text-notch-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 cursor-pointer ${
                    activeCat === c
                      ? "bg-notch-blue text-white"
                      : "bg-notch-faint text-notch-dim hover:text-notch-text"
                  }`}
                >
                  <span>
                    {c} ({cnt})
                  </span>
                  {activeCat === c && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        demoActions.deleteBookmarkCat(c);
                        setActiveCat("ALL");
                      }}
                      title={`Delete category "${c}"`}
                      className="ml-0.5 opacity-80 hover:opacity-100"
                    >
                      <X className="size-2.5" />
                    </span>
                  )}
                </button>
              </div>
            );
          })}
          {data.bookmarks.cats.length > 0 && unsortedCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveCat(UNSORTED_KEY)}
              className={`h-6 px-2.5 rounded-full text-notch-xs font-semibold whitespace-nowrap cursor-pointer ${
                activeCat === UNSORTED_KEY
                  ? "bg-notch-blue text-white"
                  : "bg-notch-faint text-notch-dim hover:text-notch-text"
              }`}
            >
              Unsorted ({unsortedCount})
            </button>
          )}
          {newCatOpen ? (
            <input
              autoFocus
              value={newCatInput}
              maxLength={40}
              placeholder="New category"
              onChange={(e) => setNewCatInput(e.target.value)}
              onBlur={() => {
                if (newCatInput.trim()) {
                  const created = demoActions.addBookmarkCat(newCatInput);
                  if (created) setActiveCat(created);
                }
                setNewCatOpen(false);
                setNewCatInput("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (newCatInput.trim()) {
                    const created = demoActions.addBookmarkCat(newCatInput);
                    if (created) setActiveCat(created);
                  }
                  setNewCatOpen(false);
                  setNewCatInput("");
                } else if (e.key === "Escape") {
                  e.stopPropagation();
                  setNewCatOpen(false);
                  setNewCatInput("");
                }
              }}
              className="h-6 w-24 px-2 rounded-full bg-notch-fg/15 text-notch-xs outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => setNewCatOpen(true)}
              title="New category"
              className="h-6 w-6 rounded-full bg-notch-faint text-notch-dim hover:text-notch-text grid place-items-center flex-none cursor-pointer"
            >
              <Plus className="size-3" />
            </button>
          )}
        </div>

        <label className="w-32 h-6 px-2 rounded-notch-control bg-notch-faint flex items-center gap-1.5 flex-none">
          <Search className="size-3 text-notch-dim flex-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="w-full min-w-0 bg-transparent text-notch-xs outline-none placeholder:text-notch-dim"
          />
        </label>
      </div>

      {/* Inline Bookmark Editor */}
      {editingBm && (
        <form
          onSubmit={saveEditor}
          className="rounded-notch-panel p-2 bg-notch-popover border border-notch-border flex flex-col gap-1.5 flex-none"
        >
          <div className="flex gap-1.5">
            <Field
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Title"
              className="flex-1 min-w-0 h-7"
            />
            <select
              value={editCat}
              onChange={(e) => setEditCat(e.target.value)}
              className="h-7 px-2 rounded-notch-input bg-notch-faint text-notch-xs font-semibold outline-none"
            >
              <option value="" className="text-black">
                No category
              </option>
              {data.bookmarks.cats.map((c) => (
                <option key={c} value={c} className="text-black">
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <Field
              value={editUrl}
              onChange={(e) => setEditUrl(e.target.value)}
              placeholder="https://…"
              className="flex-1 min-w-0 h-7"
            />
            <PillButton onClick={() => setEditingBm(null)}>Cancel</PillButton>
            <PillButton type="submit" variant="primary">
              Save
            </PillButton>
          </div>
        </form>
      )}

      {/* Bookmarks Grid */}
      <ScrollArea className="flex-1 min-h-0 grid grid-cols-2 gap-1.5 content-start pr-1">
        {items.length === 0 ? (
          <div className="col-span-2 py-8 flex flex-col items-center justify-center text-notch-dim gap-1">
            <Bookmark className="size-5 opacity-60" />
            <span className="text-notch-base">
              {query ? "No bookmarks match" : "No bookmarks in this category"}
            </span>
          </div>
        ) : (
          items.map((b) => (
            <div
              key={b.id}
              onClick={(e) => openBookmark(b, e.ctrlKey)}
              onAuxClick={(e) => {
                if (e.button === 1) openBookmark(b, true);
              }}
              title={`${b.title}\n${b.url}`}
              className="group h-9 px-2 rounded-notch-input bg-notch-fg/5 hover:bg-notch-fg/10 flex items-center gap-2 cursor-pointer transition-colors"
            >
              <span className="size-6 rounded-notch-control bg-notch-faint grid place-items-center flex-none text-notch-dim">
                <Link className="size-3" />
              </span>
              <div className="flex-1 min-w-0 leading-tight">
                <b className="bidi-plain block text-notch-sm font-semibold truncate">
                  {b.title || hostOf(b.url)}
                </b>
                <small className="block text-notch-micro text-notch-dim truncate">
                  {hostOf(b.url)}
                  {activeCat === "ALL" && b.cat ? ` · ${b.cat}` : ""}
                </small>
              </div>
              <div className="flex items-center gap-0.5 flex-none">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openEditor(b);
                  }}
                  title="Edit"
                  className="opacity-0 group-hover:opacity-100 size-5 rounded-notch-control grid place-items-center text-notch-dim hover:text-notch-text"
                >
                  <Pencil className="size-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void navigator.clipboard?.writeText(b.url);
                    demoActions.showToast("Link copied", hostOf(b.url));
                  }}
                  title="Copy link"
                  className="opacity-0 group-hover:opacity-100 size-5 rounded-notch-control grid place-items-center text-notch-dim hover:text-notch-text"
                >
                  <Copy className="size-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    demoActions.deleteBookmark(b.id);
                    demoActions.showToast("Bookmark deleted", hostOf(b.url));
                  }}
                  title="Delete"
                  className="opacity-0 group-hover:opacity-100 size-5 rounded-notch-control grid place-items-center text-notch-dim hover:text-notch-red"
                >
                  <Trash2 className="size-3" />
                </button>
                <ExternalLink className="size-3 text-notch-dim opacity-0 group-hover:opacity-100" />
              </div>
            </div>
          ))
        )}
      </ScrollArea>
    </div>
  );
}
