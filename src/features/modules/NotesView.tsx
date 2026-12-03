import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  demoActions,
  noteTitleOf,
  useDemoStore,
} from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import {
  Check,
  CircleCheck,
  Plus,
  RotateCcw,
  RotateCw,
  Shuffle,
  StickyNote,
  Trash2,
  X,
} from "../../ui/icons";
import { Field, PillButton, ScrollArea, Segmented } from "../../ui/primitives";

interface FlashCard {
  q: string;
  a: string;
}

interface CardRun {
  id: string;
  cards: FlashCard[];
  queue: number[];
  done: number;
  missed: number[];
  flipped: boolean;
  part: boolean;
  end: boolean;
  shuffle: boolean;
  prev: { got: number; of: number } | null;
}

interface AddCardState {
  id: string | null;
  deckName: string;
  q: string;
  a: string;
  lastAdded: string;
}

const BULLET_RE = /^\s*(?:[-*•]|\d+[.)])\s+/;

function parseCardsFromBody(body: string): FlashCard[] {
  const out: FlashCard[] = [];
  for (const line of (body || "").split(/\r?\n/)) {
    const m = line.match(/^(.*?)\s+::\s+(.*)$/) || line.match(/^(.*?)::(.*)$/);
    if (!m) continue;
    const q = m[1].replace(BULLET_RE, "").trim();
    const a = m[2].trim();
    if (q && a) out.push({ q, a });
  }
  return out;
}

function cleanCardField(t: string): string {
  return (t || "")
    .replace(/\s+/g, " ")
    .replace(/(^| )::(?= |$)/g, "$1")
    .replace(/ {2,}/g, " ")
    .trim();
}

function shuffleIndices(arr: number[]): number[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function toEditableText(note: { title: string; body: string }): string {
  const rawTitle = (note.title || "").trim();
  const body = note.body || "";
  if (!rawTitle) return body;
  const firstNonEmpty = body.split(/\r?\n/).find((l) => l.trim())?.trim();
  if (firstNonEmpty === rawTitle) return body;
  return body ? `${rawTitle}\n${body}` : rawTitle;
}

export default function NotesView(_props: ModuleViewProps) {
  const { data, activeNoteId } = useDemoStore();
  const [viewMode, setViewMode] = useState<"notes" | "cards">("notes");
  const [draftBody, setDraftBody] = useState("");
  const [dirtyId, setDirtyId] = useState<string | null>(null);
  const [run, setRun] = useState<CardRun | null>(null);
  const [addForm, setAddForm] = useState<AddCardState | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const saveTimerRef = useRef<number>(0);
  const qInputRef = useRef<HTMLInputElement | null>(null);
  const aInputRef = useRef<HTMLInputElement | null>(null);

  const sortedNotes = useMemo(
    () => [...data.notes].sort((a, b) => b.updated - a.updated),
    [data.notes],
  );

  const activeNote =
    sortedNotes.find((n) => n.id === activeNoteId) ?? sortedNotes[0] ?? null;

  const flushDraft = useCallback(
    (targetId: string | null, text: string) => {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = 0;
      if (!targetId) return;
      const note = data.notes.find((n) => n.id === targetId);
      if (!note) return;
      const firstLine =
        text
          .split(/\r?\n/)
          .find((l) => l.trim())
          ?.trim() || "New note";
      demoActions.updateNote(targetId, { title: firstLine, body: text });
      setDirtyId(null);
    },
    [data.notes],
  );

  useEffect(() => {
    if (!activeNote) {
      setDraftBody("");
      setDirtyId(null);
      return;
    }
    if (dirtyId !== activeNote.id) {
      setDraftBody(toEditableText(activeNote));
    }
  }, [activeNote, dirtyId]);

  useEffect(() => {
    return () => {
      window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const decks = useMemo(
    () =>
      sortedNotes
        .map((n) => ({ note: n, cards: parseCardsFromBody(n.body) }))
        .filter((d) => d.cards.length > 0),
    [sortedNotes],
  );

  const activeCardsCount = useMemo(
    () => parseCardsFromBody(draftBody).length,
    [draftBody],
  );

  const defaultDeckName = useMemo(() => {
    const taken = new Set(data.notes.map((n) => noteTitleOf(n)));
    if (!taken.has("Cards")) return "Cards";
    let idx = 2;
    while (taken.has(`Cards ${idx}`)) idx++;
    return `Cards ${idx}`;
  }, [data.notes]);

  const startDeck = useCallback(
    (noteId: string, customCards?: FlashCard[], part = false) => {
      const note = data.notes.find((n) => n.id === noteId);
      if (!note) return;
      const cards = customCards ?? parseCardsFromBody(note.body);
      if (cards.length === 0) return;
      setAddForm(null);
      const useShuffle = Boolean(note.study?.shuffle);
      const indices = cards.map((_, i) => i);
      setRun({
        id: noteId,
        cards,
        queue: useShuffle ? shuffleIndices(indices) : indices,
        done: 0,
        missed: [],
        flipped: false,
        part,
        end: false,
        shuffle: useShuffle,
        prev:
          !part && note.study?.of
            ? { got: note.study.got, of: note.study.of }
            : null,
      });
    },
    [data.notes],
  );

  const gradeCard = useCallback(
    (ok: boolean) => {
      setRun((prev) => {
        if (!prev || prev.end) return prev;
        if (!prev.flipped) return { ...prev, flipped: true };
        const [curIdx, ...rest] = prev.queue;
        const nextQueue = ok ? rest : [...rest, curIdx];
        const nextDone = ok ? prev.done + 1 : prev.done;
        const nextMissed = ok
          ? prev.missed
          : prev.missed.includes(curIdx)
            ? prev.missed
            : [...prev.missed, curIdx];
        const ended = nextQueue.length === 0;
        if (ended && !prev.part) {
          demoActions.updateNote(prev.id, {
            study: {
              got: prev.cards.length - nextMissed.length,
              of: prev.cards.length,
              at: Date.now(),
              shuffle: prev.shuffle,
            },
          });
        }
        return {
          ...prev,
          queue: nextQueue,
          done: nextDone,
          missed: nextMissed,
          flipped: false,
          end: ended,
        };
      });
    },
    [],
  );

  const toggleShuffle = useCallback(() => {
    setRun((prev) => {
      if (!prev) return prev;
      const nextShuffle = !prev.shuffle;
      let nextQueue = prev.queue;
      if (!prev.end && prev.queue.length > 1) {
        const [cur, ...rest] = prev.queue;
        const missedSet = new Set(prev.missed);
        const fresh = rest.filter((i) => !missedSet.has(i));
        const again = rest.filter((i) => missedSet.has(i));
        nextQueue = [
          cur,
          ...(nextShuffle
            ? shuffleIndices(fresh)
            : fresh.sort((a, b) => a - b)),
          ...again,
        ];
      }
      demoActions.updateNote(prev.id, {
        study: {
          got: prev.cards.length - prev.missed.length,
          of: prev.cards.length,
          at: Date.now(),
          shuffle: nextShuffle,
        },
      });
      return { ...prev, shuffle: nextShuffle, queue: nextQueue };
    });
  }, []);

  const handleSubmitAddCard = () => {
    if (!addForm) return;
    const q = cleanCardField(addForm.q);
    const a = cleanCardField(addForm.a);
    if (!q) {
      qInputRef.current?.focus();
      return;
    }
    if (!a) {
      aInputRef.current?.focus();
      return;
    }
    const line = `${q} :: ${a}`;
    const existing = addForm.id
      ? data.notes.find((n) => n.id === addForm.id)
      : null;

    let targetNoteId = existing?.id ?? null;
    if (existing) {
      const cleanedBody = existing.body.replace(/\n+$/, "");
      const nextBody = cleanedBody ? `${cleanedBody}\n${line}` : line;
      demoActions.updateNote(existing.id, {
        title: noteTitleOf(existing),
        body: nextBody,
      });
    } else {
      const name = cleanCardField(addForm.deckName) || defaultDeckName;
      targetNoteId = demoActions.addNote(name, `${name}\n${line}`);
    }

    if (run && targetNoteId && run.id === targetNoteId && !run.end) {
      setRun((prev) =>
        prev
          ? {
              ...prev,
              cards: [...prev.cards, { q, a }],
              queue: [...prev.queue, prev.cards.length],
            }
          : prev,
      );
    }

    setAddForm((prev) =>
      prev ? { ...prev, id: targetNoteId, q: "", a: "", lastAdded: q } : prev,
    );
    qInputRef.current?.focus();
  };

  // Keyboard shortcuts while studying cards (matches Poni notes.js)
  useEffect(() => {
    if (viewMode !== "cards") return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (addForm) {
        if (k === "Escape") {
          e.stopPropagation();
          setAddForm(null);
        }
        return;
      }
      if (!run) return;
      if (k === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setRun(null);
      } else if (k === "a") {
        e.preventDefault();
        setAddForm({ id: run.id, deckName: "", q: "", a: "", lastAdded: "" });
      } else if (run.end) {
        if (k === "Enter" || k === " ") {
          e.preventDefault();
          startDeck(run.id);
        } else if (k === "m" && run.missed.length > 0) {
          e.preventDefault();
          startDeck(
            run.id,
            run.missed.map((idx) => run.cards[idx]),
            true,
          );
        }
      } else if (k === " " || k === "Enter") {
        e.preventDefault();
        setRun((r) => (r ? { ...r, flipped: !r.flipped } : r));
      } else if (k === "1" || k === "ArrowLeft") {
        e.preventDefault();
        gradeCard(false);
      } else if (k === "2" || k === "ArrowRight") {
        e.preventDefault();
        gradeCard(true);
      } else if (k === "s") {
        e.preventDefault();
        toggleShuffle();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [addForm, gradeCard, run, startDeck, toggleShuffle, viewMode]);

  const handleTextareaChange = (val: string) => {
    setDraftBody(val);
    if (!activeNote) {
      const firstLine =
        val
          .split(/\r?\n/)
          .find((l) => l.trim())
          ?.trim() || "New note";
      const createdId = demoActions.addNote(firstLine, val);
      demoActions.selectNote(createdId);
      return;
    }
    setDirtyId(activeNote.id);
    const id = activeNote.id;
    window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      flushDraft(id, val);
    }, 350);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      e.key !== "Tab" ||
      e.shiftKey ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.nativeEvent.isComposing
    ) {
      return;
    }
    const ta = e.currentTarget;
    const v = ta.value;
    const at = ta.selectionStart;
    if (at !== ta.selectionEnd) return;
    const start = v.lastIndexOf("\n", at - 1) + 1;
    let end = v.indexOf("\n", at);
    if (end < 0) end = v.length;
    const line = v.slice(start, end);
    if (!line.trim() || /(^|\s)::(\s|$)/.test(line)) return;
    e.preventDefault();
    const before = v.slice(start, at);
    const after = v.slice(at, end);
    const insert = `${/\s$/.test(before) ? "" : " "}::${/^\s/.test(after) ? "" : " "}`;
    const nextVal = v.slice(0, at) + insert + v.slice(at);
    handleTextareaChange(nextVal);
    window.requestAnimationFrame(() => {
      const pos = at + insert.length + (/^\s/.test(after) ? 1 : 0);
      ta.setSelectionRange(pos, pos);
    });
  };

  return (
    <div className="h-full flex gap-2.5 pt-2">
      {/* Left Sidebar: Notes list or Card Decks */}
      <div className="w-[174px] flex-none flex flex-col gap-1.5 min-h-0">
        <div className="flex items-center gap-1.5">
          <Segmented<"notes" | "cards">
            value={viewMode}
            onChange={(m) => {
              if (dirtyId) flushDraft(dirtyId, draftBody);
              setViewMode(m);
              setAddForm(null);
            }}
            options={[
              { id: "notes", label: "Notes" },
              { id: "cards", label: "Cards" },
            ]}
            className="flex-1"
          />
          <button
            type="button"
            onClick={() => {
              if (viewMode === "cards") {
                setAddForm({
                  id: null,
                  deckName: "",
                  q: "",
                  a: "",
                  lastAdded: "",
                });
              } else {
                if (dirtyId) flushDraft(dirtyId, draftBody);
                const id = demoActions.addNote("New note", "");
                demoActions.selectNote(id);
                setDraftBody("");
                window.requestAnimationFrame(() => textareaRef.current?.focus());
              }
            }}
            title={viewMode === "cards" ? "New deck" : "New note"}
            className="size-8 rounded-notch-input bg-notch-faint hover:bg-notch-fg/15 grid place-items-center flex-none cursor-pointer"
          >
            <Plus className="size-3.5" />
          </button>
        </div>

        <ScrollArea className="flex-1 min-h-0 flex flex-col gap-0.5">
          {viewMode === "notes" ? (
            sortedNotes.length === 0 ? (
              <div className="py-8 flex flex-col items-center justify-center gap-1 text-notch-xs text-notch-dim">
                <StickyNote className="size-4 opacity-60" />
                <span>No notes yet</span>
              </div>
            ) : (
              sortedNotes.map((n) => {
                const on = activeNote?.id === n.id;
                const lines = (n.body || "")
                  .split(/\r?\n/)
                  .map((l) => l.trim())
                  .filter(Boolean);
                const preview = lines.slice(1).join(" ") || "No additional text";
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (dirtyId) flushDraft(dirtyId, draftBody);
                      demoActions.selectNote(n.id);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-notch-input transition-colors cursor-pointer ${
                      on
                        ? "bg-notch-fg/15"
                        : "hover:bg-notch-faint"
                    }`}
                  >
                    <b className="bidi-plain block text-notch-base font-semibold truncate">
                      {noteTitleOf(n)}
                    </b>
                    <small className="bidi-plain block text-notch-2xs text-notch-dim truncate">
                      {new Date(n.updated).toLocaleDateString([], {
                        day: "numeric",
                        month: "short",
                      })}{" "}
                      · {preview}
                    </small>
                  </button>
                );
              })
            )
          ) : decks.length === 0 ? (
            <div className="py-8 flex flex-col items-center justify-center gap-1 text-notch-xs text-notch-dim text-center px-2">
              <span>No card decks yet</span>
            </div>
          ) : (
            decks.map(({ note, cards }) => {
              const on = addForm ? addForm.id === note.id : run?.id === note.id;
              return (
                <div
                  key={note.id}
                  onClick={() => startDeck(note.id)}
                  className={`group flex items-center gap-1.5 px-2.5 py-1.5 rounded-notch-input transition-colors cursor-pointer ${
                    on
                      ? "bg-notch-fg/15"
                      : "hover:bg-notch-faint"
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <b className="bidi-plain block text-notch-base font-semibold truncate">
                      {noteTitleOf(note)}
                    </b>
                    <small className="block text-notch-2xs text-notch-dim truncate">
                      {cards.length} {cards.length === 1 ? "card" : "cards"}
                      {note.study?.of
                        ? ` · last ${note.study.got}/${note.study.of}`
                        : ""}
                    </small>
                  </div>
                  <button
                    type="button"
                    title="Add cards"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAddForm({
                        id: note.id,
                        deckName: "",
                        q: "",
                        a: "",
                        lastAdded: "",
                      });
                    }}
                    className="opacity-0 group-hover:opacity-100 size-5 rounded-notch-control grid place-items-center text-notch-dim hover:text-notch-text hover:bg-notch-fg/10 cursor-pointer"
                  >
                    <Plus className="size-3" />
                  </button>
                </div>
              );
            })
          )}
        </ScrollArea>
      </div>

      {/* Right Editor or Flashcards */}
      {viewMode === "notes" ? (
        <div className="flex-1 min-w-0 rounded-notch-card bg-notch-card px-3 py-2.5 flex flex-col gap-1.5">
          <textarea
            ref={textareaRef}
            value={draftBody}
            onChange={(e) => handleTextareaChange(e.target.value)}
            onBlur={() => {
              if (dirtyId) flushDraft(dirtyId, draftBody);
            }}
            onKeyDown={handleTextareaKeyDown}
            placeholder="Start typing… First line is the title. Press Tab after a question for ‘ :: ’."
            className="bidi-plain flex-1 resize-none bg-transparent outline-none text-notch-base leading-relaxed thin-scrollbar"
          />
          <div className="flex items-center justify-between text-notch-caption text-notch-dim pt-1 border-t border-notch-fg/8">
            <span>
              {activeNote
                ? `Edited ${new Date(activeNote.updated).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })} · `
                : ""}
              {draftBody.length} chars
              {activeCardsCount > 0 ? ` · ${activeCardsCount} cards` : ""}
            </span>
            {activeNote && data.notes.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  window.clearTimeout(saveTimerRef.current);
                  setDirtyId(null);
                  demoActions.deleteNote(activeNote.id);
                }}
                title="Delete note"
                className="w-6 h-5 rounded-notch-control grid place-items-center hover:bg-notch-faint hover:text-notch-red cursor-pointer"
              >
                <Trash2 className="size-3" />
              </button>
            )}
          </div>
        </div>
      ) : addForm ? (
        /* Add Card / New Deck Form */
        <div className="flex-1 min-w-0 rounded-notch-card bg-notch-card p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            {addForm.id ? (
              <div className="flex items-center gap-1.5 min-w-0 text-notch-base">
                <span className="text-notch-dim">Add to</span>
                <b className="truncate">
                  {noteTitleOf(
                    data.notes.find((n) => n.id === addForm.id) ?? {
                      title: "",
                      body: "",
                    },
                  )}
                </b>
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-notch-xs text-notch-dim flex-none">
                  New deck
                </span>
                <Field
                  value={addForm.deckName}
                  onChange={(e) =>
                    setAddForm((p) => (p ? { ...p, deckName: e.target.value } : p))
                  }
                  placeholder={defaultDeckName}
                  className="flex-1 min-w-0 h-8"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      qInputRef.current?.focus();
                    }
                  }}
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => setAddForm(null)}
              className="size-6 rounded-notch-control grid place-items-center text-notch-dim hover:text-notch-text hover:bg-notch-faint cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          </div>

          <Field
            ref={qInputRef}
            autoFocus
            value={addForm.q}
            onChange={(e) =>
              setAddForm((p) => (p ? { ...p, q: e.target.value } : p))
            }
            placeholder="Question"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                aInputRef.current?.focus();
              }
            }}
          />
          <div className="flex items-center gap-1.5">
            <Field
              ref={aInputRef}
              value={addForm.a}
              onChange={(e) =>
                setAddForm((p) => (p ? { ...p, a: e.target.value } : p))
              }
              placeholder="Answer"
              className="flex-1 min-w-0"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSubmitAddCard();
                }
              }}
            />
            <PillButton variant="primary" onClick={handleSubmitAddCard}>
              <Plus className="size-3" /> Add
            </PillButton>
          </div>
          <div className="text-notch-caption text-notch-dim flex items-center gap-1">
            {addForm.lastAdded ? (
              <>
                <Check className="size-3 text-notch-green" />
                <span>Added: {addForm.lastAdded}</span>
              </>
            ) : (
              <span>Enter advances Question → Answer → adds card. Esc to finish.</span>
            )}
          </div>

          <ScrollArea className="flex-1 min-h-0 flex flex-col gap-1 pt-1 border-t border-notch-fg/8">
            {addForm.id ? (
              parseCardsFromBody(
                data.notes.find((n) => n.id === addForm.id)?.body ?? "",
              )
                .reverse()
                .map((c, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-2 text-notch-xs px-1.5 py-0.5 rounded bg-notch-fg/5"
                  >
                    <span className="truncate flex-1">{c.q}</span>
                    <em className="not-italic text-notch-orange">::</em>
                    <span className="truncate flex-1 text-notch-dim">
                      {c.a}
                    </span>
                  </div>
                ))
            ) : (
              <span className="text-notch-xs text-notch-dim">
                Each card is saved as a line in its note so you can edit it there too.
              </span>
            )}
          </ScrollArea>
        </div>
      ) : run ? (
        /* Flashcard Study Runner */
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <div className="flex items-center gap-2 text-notch-xs text-notch-dim">
            <span className="font-semibold tabular-nums text-notch-text">
              {run.done}/{run.cards.length}
            </span>
            <div className="flex-1 h-1.5 rounded-full bg-notch-faint overflow-hidden">
              <div
                className="h-full bg-notch-green transition-all duration-200"
                style={{
                  width: `${Math.round((run.done / Math.max(1, run.cards.length)) * 100)}%`,
                }}
              />
            </div>
            {!run.end && run.missed.length > 0 && (
              <span
                title="Cards to review again this round"
                className="inline-flex items-center gap-1 text-notch-orange font-semibold"
              >
                <RotateCcw className="size-2.5" />
                {run.queue.filter((idx) => run.missed.includes(idx)).length}
              </span>
            )}
            <button
              type="button"
              onClick={() =>
                setAddForm({
                  id: run.id,
                  deckName: "",
                  q: "",
                  a: "",
                  lastAdded: "",
                })
              }
              title="Add cards (A)"
              className="size-6 rounded-notch-control grid place-items-center hover:bg-notch-faint hover:text-notch-text cursor-pointer"
            >
              <Plus className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={toggleShuffle}
              title="Shuffle (S)"
              className={`size-6 rounded-notch-control grid place-items-center cursor-pointer ${
                run.shuffle
                  ? "bg-notch-blue/20 text-notch-blue"
                  : "hover:bg-notch-faint hover:text-notch-text"
              }`}
            >
              <Shuffle className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setRun(null)}
              title="Back to decks (Esc)"
              className="size-6 rounded-notch-control grid place-items-center hover:bg-notch-faint hover:text-notch-text cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {run.end ? (
            <>
              <div className="flex-1 rounded-notch-card bg-notch-card p-4 flex flex-col items-center justify-center text-center gap-1.5">
                <div className="inline-flex items-center gap-2 text-notch-lg font-bold text-notch-green">
                  <CircleCheck className="size-5" /> Round done
                </div>
                <div className="text-notch-base">
                  {run.missed.length === 0
                    ? `All ${run.cards.length} right the first time`
                    : `${run.cards.length - run.missed.length} of ${run.cards.length} right the first time`}
                </div>
                {run.prev && (
                  <small className="text-notch-xs text-notch-dim">
                    Last time {run.prev.got}/{run.prev.of}
                  </small>
                )}
              </div>
              <div className="flex justify-center gap-2">
                <PillButton onClick={() => startDeck(run.id)}>
                  <RotateCw className="size-3" /> Study again
                </PillButton>
                {run.missed.length > 0 && (
                  <PillButton
                    variant="primary"
                    onClick={() =>
                      startDeck(
                        run.id,
                        run.missed.map((i) => run.cards[i]),
                        true,
                      )
                    }
                  >
                    Only the {run.missed.length} missed
                  </PillButton>
                )}
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  setRun((r) => (r ? { ...r, flipped: !r.flipped } : r))
                }
                className="flex-1 rounded-notch-card bg-notch-card hover:bg-notch-fg/10 p-4 flex flex-col items-center justify-center text-center gap-2 transition-colors cursor-pointer"
              >
                {run.flipped ? (
                  <>
                    <span className="bidi-plain text-notch-xs text-notch-dim">
                      {run.cards[run.queue[0]].q}
                    </span>
                    <span className="bidi-plain text-notch-lg font-semibold">
                      {run.cards[run.queue[0]].a}
                    </span>
                  </>
                ) : (
                  <span className="bidi-plain text-notch-lg font-semibold">
                    {run.cards[run.queue[0]].q}
                  </span>
                )}
              </button>
              <div className="flex justify-center gap-2">
                {run.flipped ? (
                  <>
                    <PillButton
                      onClick={() => gradeCard(false)}
                      className="bg-notch-orange/15 text-notch-orange border-notch-orange/30 hover:bg-notch-orange/25"
                    >
                      Again <kbd className="text-notch-micro opacity-70 ml-1">1</kbd>
                    </PillButton>
                    <PillButton
                      onClick={() => gradeCard(true)}
                      className="bg-notch-green/20 text-notch-green border-notch-green/30 hover:bg-notch-green/30"
                    >
                      Got it{" "}
                      <kbd className="text-notch-micro opacity-70 ml-1">2</kbd>
                    </PillButton>
                  </>
                ) : (
                  <PillButton
                    onClick={() =>
                      setRun((r) => (r ? { ...r, flipped: true } : r))
                    }
                  >
                    Show answer{" "}
                    <kbd className="text-notch-micro opacity-70 ml-1">Space</kbd>
                  </PillButton>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        /* Intro / Empty State */
        <div className="flex-1 min-w-0 rounded-notch-card bg-notch-card p-4 flex flex-col items-center justify-center text-center gap-2">
          <b className="text-base">
            {decks.length > 0
              ? "Pick a deck to study"
              : "Make cards from your notes"}
          </b>
          <p className="text-notch-xs text-notch-dim max-w-[310px] leading-relaxed">
            Each line written{" "}
            <code className="px-1.5 py-0.5 rounded bg-notch-faint">
              question :: answer
            </code>{" "}
            in a note is a card (press Tab after a question).{" "}
            <b>Again</b> brings a card back later; <b>Got it</b> marks it known.
          </p>
          {decks.length === 0 && (
            <div className="flex items-center gap-2 pt-1">
              <PillButton
                variant="primary"
                onClick={() =>
                  setAddForm({
                    id: null,
                    deckName: "",
                    q: "",
                    a: "",
                    lastAdded: "",
                  })
                }
              >
                <Plus className="size-3" /> New deck
              </PillButton>
              <PillButton
                onClick={() => {
                  setViewMode("notes");
                  const id = demoActions.addNote("New note", "");
                  demoActions.selectNote(id);
                }}
              >
                New note
              </PillButton>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
