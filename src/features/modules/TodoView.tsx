import { useEffect, useMemo, useRef, useState } from "react";
import {
  demoActions,
  getNoteTitle,
  useDemoStore,
} from "../../demo/demoStore";
import type {
  DemoTodoItem,
  DemoTodoRepeat,
  TodoPowerAction,
} from "../../demo/fixtures";
import {
  formatNlpLabel,
  formatRepeatLabel,
  nextRepeatDue,
  parseTodoNlp,
} from "../../demo/nlp";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { useSettings } from "../../settings/store";
import { HeaderActions } from "../../shell/headerContext";
import {
  AlignLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Flag,
  Link,
  ListChecks,
  Moon,
  Pencil,
  Plus,
  Power,
  Repeat,
  RotateCcw,
  RotateCw,
  StickyNote,
  Trash2,
  X,
} from "../../ui/icons";
import { Field, IconButton, PillButton, ScrollArea, Segmented } from "../../ui/primitives";

type TodoFilter = "all" | "active" | "done" | "trash";

const MIN_MS = 60_000;
const DAY_SHORT_INITIALS = ["S", "M", "T", "W", "T", "F", "S"];
const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const LATE_CHOICES: Array<[number, string]> = [
  [0, "Never"],
  [1, "1m"],
  [3, "3m"],
  [5, "5m"],
  [10, "10m"],
  [30, "30m"],
  [60, "1h"],
];

function powerLabel(p?: TodoPowerAction | null): string {
  if (p === "shutdown") return "Shut down PC";
  if (p === "sleep") return "Put PC to sleep";
  if (p === "restart") return "Restart PC";
  return "";
}

function PowerIcon({
  power,
  className = "size-3",
}: {
  power: TodoPowerAction;
  className?: string;
}) {
  if (power === "sleep") return <Moon className={className} />;
  if (power === "restart") return <RotateCw className={className} />;
  return <Power className={className} />;
}

function formatAgo(t: number | undefined, now: number): string {
  if (!t) return "";
  const m = Math.round((now - t) / MIN_MS);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}

function formatDueLabel(due: number, now: number, h24: boolean): string {
  const left = due - now;
  if (left < 0) {
    const m = Math.round(-left / MIN_MS);
    if (m < 1) return "Now";
    if (m < 60) return `${m}m late`;
    if (m < 1440) return `${Math.round(m / 60)}h late`;
    return "Overdue";
  }
  if (left < 60 * MIN_MS) {
    return `in ${Math.max(1, Math.ceil(left / MIN_MS))}m`;
  }
  const hm = (ts: number) =>
    new Date(ts).toLocaleTimeString([], {
      hour: h24 ? "2-digit" : "numeric",
      minute: "2-digit",
      hour12: !h24,
    });
  const d = new Date(due);
  const dueDay = new Date(due).setHours(0, 0, 0, 0);
  const today = new Date(now).setHours(0, 0, 0, 0);
  const days = Math.round((dueDay - today) / 86_400_000);
  if (days === 0) return hm(due);
  if (days === 1) return `Tomorrow ${hm(due)}`;
  if (days <= 6) {
    return `${d.toLocaleDateString([], { weekday: "short" })} ${hm(due)}`;
  }
  return `${d.toLocaleDateString([], { day: "numeric", month: "short" })} ${hm(due)}`;
}

function isoDayLocal(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function atClock(h: number, m: number, addDays = 0): number {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  if (addDays > 0) d.setDate(d.getDate() + addDays);
  else if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

export default function TodoView({ onOpenTab }: ModuleViewProps) {
  const { data } = useDemoStore();
  const settings = useSettings();
  const [filter, setFilter] = useState<TodoFilter>("all");
  const [draft, setDraft] = useState("");
  const [nlpDismissed, setNlpDismissed] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const [pendingDue, setPendingDue] = useState<number | null>(null);
  const [pendingRepeat, setPendingRepeat] = useState<DemoTodoRepeat | null>(
    null,
  );
  const [pendingLate, setPendingLate] = useState<number | null | undefined>(
    undefined,
  );
  const [pendingPower, setPendingPower] = useState<TodoPowerAction | null>(null);
  const [autoPowerTitle, setAutoPowerTitle] = useState("");

  const [picking, setPicking] = useState<"new" | string | null>(null);
  const [pickDate, setPickDate] = useState(() => isoDayLocal());
  const [pickTime, setPickTime] = useState("15:00");
  const [repDays, setRepDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [repTime, setRepTime] = useState("09:00");
  const [dueBtnPulse, setDueBtnPulse] = useState(false);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [stepDrafts, setStepDrafts] = useState<Record<string, string>>({});

  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!picking && !linkingId) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        picking &&
        !target?.closest(".due-pick-pop, .due-trigger-btn")
      ) {
        setPicking(null);
      }
      if (linkingId && !target?.closest(".td-note-pick, .td-link-btn")) {
        setLinkingId(null);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [picking, linkingId]);

  const nlpMatch = useMemo(() => {
    const trimmed = draft.trim();
    if (!trimmed || nlpDismissed || pendingDue || pendingRepeat) return null;
    return parseTodoNlp(trimmed, now);
  }, [draft, nlpDismissed, now, pendingDue, pendingRepeat]);

  const activeItems = useMemo(
    () =>
      data.todo
        .filter((t) => !t.done && !t.deletedAt)
        .sort(
          (a, b) =>
            (a.due ?? Number.POSITIVE_INFINITY) -
              (b.due ?? Number.POSITIVE_INFINITY) || b.created - a.created,
        ),
    [data.todo],
  );

  const doneItems = useMemo(
    () =>
      data.todo
        .filter((t) => t.done && !t.deletedAt)
        .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)),
    [data.todo],
  );

  const trashItems = useMemo(
    () =>
      data.todo
        .filter((t) => Boolean(t.deletedAt))
        .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0)),
    [data.todo],
  );

  const visible = useMemo(() => {
    if (filter === "all") return [...activeItems, ...doneItems];
    if (filter === "active") return activeItems;
    if (filter === "done") return doneItems;
    return trashItems;
  }, [activeItems, doneItems, filter, trashItems]);

  const openPicker = (target: "new" | string) => {
    if (picking === target) {
      setPicking(null);
      return;
    }
    const task = target === "new" ? null : data.todo.find((x) => x.id === target);
    const today = isoDayLocal();
    setPickDate(today);
    const baseDue = target === "new" ? pendingDue : task?.due ?? null;
    if (baseDue && baseDue > Date.now()) {
      const d = new Date(baseDue);
      setPickDate(isoDayLocal(d));
      setPickTime(
        `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
      );
    } else {
      const nextH = (new Date().getHours() + 1) % 24;
      setPickTime(`${String(nextH).padStart(2, "0")}:00`);
    }
    const rep = (target === "new" ? pendingRepeat : task?.repeat) ?? null;
    setRepDays(rep ? [...rep.days] : [1, 2, 3, 4, 5]);
    setRepTime(
      rep
        ? rep.time
        : `${String((new Date().getHours() + 1) % 24).padStart(2, "0")}:00`,
    );
    setPicking(target);
  };

  const applyPickerDue = (due: number | null) => {
    if (picking === "new") {
      setPendingDue(due);
      setPendingRepeat(null);
      if (!due) setPendingPower(null);
      inputRef.current?.focus();
    } else if (picking) {
      demoActions.setTodoDue(picking, due ?? undefined);
    }
    setPicking(null);
  };

  const applyPickerRepeat = (rep: DemoTodoRepeat | null) => {
    if (picking === "new") {
      setPendingRepeat(rep);
      setPendingDue(null);
      inputRef.current?.focus();
    } else if (picking) {
      demoActions.setTodoRepeat(picking, rep);
    }
    setPicking(null);
  };

  const applyPickerLate = (lateMin: number | null) => {
    if (picking === "new") {
      setPendingLate(lateMin);
    } else if (picking) {
      demoActions.setTodoLateMin(picking, lateMin);
    }
  };

  const applyPickerPower = (power: TodoPowerAction | null) => {
    if (picking === "new") {
      setPendingPower(power);
      const cur = draft.trim();
      if (!cur || cur === autoPowerTitle) {
        const nextTitle = power ? powerLabel(power) : "";
        setDraft(nextTitle);
        setAutoPowerTitle(nextTitle);
      }
    } else if (picking) {
      const t = data.todo.find((x) => x.id === picking);
      if (power && !t?.due && !t?.repeat) return;
      demoActions.setTodoPower(picking, power);
    }
  };

  const handleSetCustomDateTime = () => {
    const today = isoDayLocal();
    const [hh, mm] = (pickTime || "09:00").split(":").map(Number);
    let due: number | null = null;
    if (!pickDate || pickDate === today) {
      if (pickTime) due = atClock(hh || 0, mm || 0, 0);
    } else {
      const [y, mo, d] = pickDate.split("-").map(Number);
      const ts = new Date(y, (mo || 1) - 1, d || 1, hh || 9, mm || 0).getTime();
      if (ts > Date.now()) due = ts;
    }
    if (due) applyPickerDue(due);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = draft.trim();
    if (!raw) return;
    const p = nlpMatch;
    const repeat = pendingRepeat || p?.repeat || undefined;
    const text = p ? p.text : raw;
    const due = repeat
      ? nextRepeatDue(repeat)
      : pendingDue || p?.due || undefined;
    const power = pendingPower || p?.power || undefined;
    if (power && !due) {
      setDueBtnPulse(true);
      openPicker("new");
      return;
    }
    demoActions.addTodo(text, due, "normal", {
      repeat,
      lateMin: pendingLate !== undefined && !power ? pendingLate : undefined,
      power,
    });
    setDraft("");
    setPendingDue(null);
    setPendingRepeat(null);
    setPendingLate(undefined);
    setPendingPower(null);
    setAutoPowerTitle("");
    setNlpDismissed(false);
    if (filter === "done" || filter === "trash") {
      setFilter("all");
    }
  };

  const pickingTask: DemoTodoItem | null =
    picking && picking !== "new"
      ? data.todo.find((x) => x.id === picking) ?? null
      : null;

  const pickerCurrentLate =
    picking === "new"
      ? pendingLate ?? null
      : pickingTask?.lateMin ?? null;

  const pickerCurrentPower =
    picking === "new" ? pendingPower : pickingTask?.power ?? null;

  const pickerCanPower =
    picking === "new" ||
    Boolean(
      pickingTask &&
        (pickingTask.repeat || (pickingTask.due && pickingTask.due > now)),
    );

  const notesModuleOn = settings.modules.some(
    (m) => m.id === "notes" && m.on,
  );
  const sortedNotes = useMemo(
    () => [...data.notes].sort((a, b) => b.updated - a.updated),
    [data.notes],
  );

  const trashDays = settings.todoTrashDays || 7;
  const defaultLateMin = settings.todoLateMinutes || 0;

  return (
    <div
      ref={rootRef}
      className="h-full flex flex-col gap-1.5 pt-2 relative"
    >
      <HeaderActions scope="todo">
        <span className="px-2 py-0.5 rounded-full bg-notch-faint text-notch-caption font-semibold tabular-nums text-notch-dim">
          {activeItems.length} left
        </span>
      </HeaderActions>

      {/* Quick Add + Due Picker Button + Filter */}
      <form onSubmit={handleAdd} className="flex items-center gap-1.5 flex-none">
        <Field
          ref={inputRef}
          uiSize="lg"
          value={draft}
          onChange={(e) => {
            const v = e.target.value;
            if (!v.trim()) setNlpDismissed(false);
            setDraft(v);
          }}
          placeholder="Add a task… “besok jam 3”, “fri 3pm”, “15m”"
          maxLength={300}
          className="flex-1 min-w-0"
        />
        <button
          type="button"
          onClick={() => openPicker("new")}
          onAnimationEnd={() => setDueBtnPulse(false)}
          title={
            pendingRepeat
              ? `Repeats ${formatRepeatLabel(pendingRepeat)}`
              : pendingDue
                ? `Due ${new Date(pendingDue).toLocaleString()}`
                : "Add time or repeat"
          }
          className={`due-trigger-btn h-[30px] px-2.5 rounded-notch-input border inline-flex items-center gap-1.5 text-notch-xs font-semibold flex-none transition-colors cursor-pointer ${
            pendingDue || pendingRepeat || pendingPower || pendingLate != null
              ? "bg-notch-orange/15 border-notch-orange/40 text-notch-orange"
              : "bg-notch-fg/5 border-notch-border text-notch-dim hover:text-notch-text"
          } ${dueBtnPulse ? "ring-2 ring-notch-red" : ""}`}
        >
          {pendingRepeat ? (
            <>
              <Repeat className="size-3" />
              <span className="max-w-[92px] truncate">
                {formatRepeatLabel(pendingRepeat)}
              </span>
            </>
          ) : (
            <>
              <Clock className="size-3" />
              {pendingDue && (
                <span>{formatDueLabel(pendingDue, now, settings.clock24h)}</span>
              )}
            </>
          )}
          {pendingPower && <PowerIcon power={pendingPower} className="size-3 text-notch-red" />}
          {pendingLate != null && !pendingPower && <Flag className="size-2.5 opacity-80" />}
        </button>
        <PillButton type="submit" variant="primary" disabled={!draft.trim()}>
          <Plus className="size-3" /> Add
        </PillButton>
        <Segmented<TodoFilter>
          value={filter}
          onChange={setFilter}
          options={[
            { id: "all", label: `All (${activeItems.length + doneItems.length})` },
            { id: "active", label: `Open (${activeItems.length})` },
            { id: "done", label: `Done (${doneItems.length})` },
            { id: "trash", label: `Trash (${trashItems.length})` },
          ]}
        />
      </form>

      {/* Live NLP Detection Chip */}
      {nlpMatch && (
        <div className="flex items-center flex-none -mt-0.5">
          <span className="inline-flex items-center gap-1.5 h-6 pl-2 pr-1 rounded-notch-control text-notch-caption font-semibold text-notch-orange bg-notch-orange/15">
            {nlpMatch.power ? (
              <PowerIcon power={nlpMatch.power} className="size-3" />
            ) : nlpMatch.repeat ? (
              <Repeat className="size-3" />
            ) : (
              <Clock className="size-3" />
            )}
            <span>{formatNlpLabel(nlpMatch, now, settings.clock24h)}</span>
            <button
              type="button"
              onClick={() => {
                setNlpDismissed(true);
                inputRef.current?.focus();
              }}
              title="Keep text as typed (no reminder)"
              className="size-4 rounded-notch-micro grid place-items-center opacity-70 hover:opacity-100 hover:bg-notch-orange/25 cursor-pointer"
            >
              <X className="size-2.5" />
            </button>
          </span>
        </div>
      )}

      {/* Inline Time / Repeat / Power / Late Picker Popover */}
      {picking && (
        <div className="due-pick-pop absolute left-0 right-0 top-[42px] z-30 rounded-notch-panel p-2.5 bg-notch-popover border border-notch-border shadow-2xl flex flex-col gap-2 text-notch-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-notch-dim mr-0.5">Remind</span>
            {[5, 15, 30, 60, 120].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => applyPickerDue(Date.now() + m * MIN_MS)}
                className="px-2 py-1 rounded-notch-control bg-notch-faint hover:bg-notch-fg/15 font-semibold cursor-pointer"
              >
                {m < 60 ? `${m}m` : `${m / 60}h`}
              </button>
            ))}
            <button
              type="button"
              onClick={() => applyPickerDue(atClock(20, 0, 0))}
              className="px-2 py-1 rounded-notch-control bg-notch-faint hover:bg-notch-fg/15 font-semibold cursor-pointer"
            >
              Tonight 20:00
            </button>
            <button
              type="button"
              onClick={() => applyPickerDue(atClock(9, 0, 1))}
              className="px-2 py-1 rounded-notch-control bg-notch-faint hover:bg-notch-fg/15 font-semibold cursor-pointer"
            >
              Tomorrow 09:00
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Field
              uiSize="sm"
              type="date"
              value={pickDate}
              min={isoDayLocal()}
              onChange={(e) => setPickDate(e.target.value)}
            />
            <Field
              uiSize="sm"
              type="time"
              value={pickTime}
              onChange={(e) => setPickTime(e.target.value)}
            />
            <PillButton variant="primary" onClick={handleSetCustomDateTime}>
              Set
            </PillButton>
            {((picking === "new" && pendingDue) ||
              (pickingTask?.due && !pickingTask?.repeat)) && (
              <PillButton onClick={() => applyPickerDue(null)}>No time</PillButton>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-notch-border">
            <span className="text-notch-dim mr-0.5">Repeat</span>
            <div className="flex items-center gap-1">
              {DAY_SHORT_INITIALS.map((ch, idx) => {
                const on = repDays.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    title={DAY_NAMES[idx]}
                    onClick={() =>
                      setRepDays((prev) =>
                        prev.includes(idx)
                          ? prev.filter((x) => x !== idx)
                          : [...prev, idx].sort((a, b) => a - b),
                      )
                    }
                    className={`size-7 rounded-full text-notch-caption font-semibold cursor-pointer transition-colors ${
                      on
                        ? "bg-notch-orange text-black"
                        : "bg-notch-faint text-notch-dim hover:text-notch-text"
                    }`}
                  >
                    {ch}
                  </button>
                );
              })}
            </div>
            <Field
              uiSize="xs"
              type="time"
              value={repTime}
              onChange={(e) => setRepTime(e.target.value)}
            />
            <PillButton
              disabled={repDays.length === 0 || !repTime}
              onClick={() =>
                applyPickerRepeat({ days: repDays, time: repTime })
              }
            >
              <Repeat className="size-3" /> Apply
            </PillButton>
            {((picking === "new" && pendingRepeat) || pickingTask?.repeat) && (
              <PillButton onClick={() => applyPickerRepeat(null)}>
                No repeat
              </PillButton>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-notch-border">
            <div className="flex items-center gap-1">
              <span className="text-notch-dim mr-0.5">When due</span>
              <button
                type="button"
                onClick={() => applyPickerPower(null)}
                className={`px-2 py-0.5 rounded-notch-control cursor-pointer ${
                  !pickerCurrentPower
                    ? "bg-notch-fg/18 text-notch-text font-semibold"
                    : "text-notch-dim hover:text-notch-text"
                }`}
              >
                Remind
              </button>
              {(["shutdown", "sleep", "restart"] as TodoPowerAction[]).map(
                (pw) => (
                  <button
                    key={pw}
                    type="button"
                    disabled={!pickerCanPower}
                    onClick={() => applyPickerPower(pw)}
                    className={`px-2 py-0.5 rounded-notch-control inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                      pickerCurrentPower === pw
                        ? "bg-notch-red/20 text-notch-red font-semibold"
                        : "text-notch-dim hover:text-notch-text"
                    }`}
                  >
                    <PowerIcon power={pw} className="size-2.5" />
                    <span className="capitalize">{pw}</span>
                  </button>
                ),
              )}
            </div>

            {!pickerCurrentPower && (
              <div className="flex items-center gap-1">
                <span className="text-notch-dim mr-0.5">
                  Auto-done
                </span>
                <button
                  type="button"
                  onClick={() => applyPickerLate(null)}
                  className={`px-1.5 py-0.5 rounded-notch-control cursor-pointer ${
                    pickerCurrentLate == null
                      ? "bg-notch-fg/18 text-notch-text font-semibold"
                      : "text-notch-dim hover:text-notch-text"
                  }`}
                >
                  Def ({defaultLateMin ? `${defaultLateMin}m` : "Off"})
                </button>
                {LATE_CHOICES.map(([mins, label]) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => applyPickerLate(mins)}
                    className={`px-1.5 py-0.5 rounded-notch-control cursor-pointer ${
                      pickerCurrentLate === mins
                        ? "bg-notch-fg/18 text-notch-text font-semibold"
                        : "text-notch-dim hover:text-notch-text"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Task List */}
      <ScrollArea className="flex-1 min-h-0 flex flex-col gap-0.5 pr-1">
        {visible.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-1.5 text-notch-base text-notch-dim py-8">
            <ListChecks className="size-5 opacity-60" />
            <span>
              {filter === "trash"
                ? `Trash is empty · items are kept ${trashDays} ${trashDays === 1 ? "day" : "days"}`
                : filter === "done"
                  ? "No completed tasks yet."
                  : "Nothing to do. Add a task above."}
            </span>
          </div>
        ) : (
          visible.map((t) => {
            const isTrash = Boolean(t.deletedAt);
            const isOpen = !isTrash && expandedId === t.id;
            const isRenaming = !isTrash && renamingId === t.id;
            const stepsDone = t.steps?.filter((s) => s.done).length ?? 0;
            const stepsTotal = t.steps?.length ?? 0;
            const linkedTitle = t.noteId ? getNoteTitle(t.noteId) : null;
            const dueDiff = t.due ? t.due - now : 0;
            const dueStateClass =
              t.due && !t.done
                ? dueDiff < 0
                  ? "bg-notch-red/15 text-notch-red"
                  : dueDiff <= 15 * MIN_MS
                    ? "bg-notch-orange/15 text-notch-orange"
                    : "bg-notch-fg/5 text-notch-dim"
                : "";
            const stepDraftVal = stepDrafts[t.id] ?? "";

            return (
              <div key={t.id} className="flex flex-col">
                <div
                  className={`group flex items-center gap-2 px-2 py-1.5 rounded-notch-input transition-colors ${
                    isOpen
                      ? "bg-notch-faint"
                      : "hover:bg-notch-faint"
                  }`}
                >
                  {isTrash ? (
                    <span className="size-5.5 grid place-items-center text-notch-dim flex-none">
                      <Trash2 className="size-3.5" />
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => demoActions.toggleTodo(t.id)}
                      className={`size-5.5 rounded-full border-notch-active flex-none grid place-items-center transition-colors cursor-pointer ${
                        t.done
                          ? "bg-notch-green border-notch-green text-[#08160d]"
                          : "border-notch-fg/40 text-transparent hover:border-notch-blue"
                      }`}
                    >
                      <Check className="size-2.5" />
                    </button>
                  )}

                  {isRenaming ? (
                    <Field
                      uiSize="xs"
                      autoFocus
                      value={renameDraft}
                      maxLength={300}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={() => {
                        if (renameDraft.trim()) {
                          demoActions.renameTodo(t.id, renameDraft);
                        }
                        setRenamingId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          if (renameDraft.trim()) {
                            demoActions.renameTodo(t.id, renameDraft);
                          }
                          setRenamingId(null);
                        } else if (e.key === "Escape") {
                          e.stopPropagation();
                          setRenamingId(null);
                        }
                      }}
                      className="flex-1 min-w-0 border-notch-blue/50! text-notch-base!"
                    />
                  ) : (
                    <span
                      onDoubleClick={() => {
                        if (isTrash) return;
                        setRenamingId(t.id);
                        setRenameDraft(t.text);
                      }}
                      title={t.text}
                      className={`bidi-plain flex-1 min-w-0 text-notch-base truncate transition-colors ${
                        t.done
                          ? "line-through text-notch-dim opacity-75"
                          : ""
                      }`}
                    >
                      {t.text}
                    </span>
                  )}

                  {/* Row Marks */}
                  {!isTrash && (
                    <div className="flex items-center gap-1 flex-none">
                      {t.power && (
                        <span
                          title={powerLabel(t.power)}
                          className={`text-notch-red ${
                            t.powerSkip ? "opacity-50 line-through" : ""
                          }`}
                        >
                          <PowerIcon power={t.power} className="size-3" />
                        </span>
                      )}
                      {t.desc && (
                        <span
                          title={t.desc}
                          className="text-notch-dim"
                        >
                          <AlignLeft className="size-3" />
                        </span>
                      )}
                      {linkedTitle && (
                        <span
                          title={`Note: ${linkedTitle}`}
                          className="text-notch-dim"
                        >
                          <StickyNote className="size-3" />
                        </span>
                      )}
                      {stepsTotal > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedId(isOpen ? null : t.id)
                          }
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-notch-control text-notch-caption font-semibold tabular-nums cursor-pointer ${
                            stepsDone === stepsTotal
                              ? "bg-notch-green/15 text-notch-green"
                              : "bg-notch-fg/5 text-notch-dim"
                          }`}
                        >
                          <ListChecks className="size-2.5" />
                          {stepsDone}/{stepsTotal}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Due / Repeat Badge */}
                  {t.due && !t.done && !isTrash && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openPicker(t.id);
                      }}
                      title={
                        t.repeat
                          ? `Repeats ${formatRepeatLabel(t.repeat)} · Next ${new Date(t.due).toLocaleString()}`
                          : `Due ${new Date(t.due).toLocaleString()}`
                      }
                      className={`due-trigger-btn inline-flex items-center gap-1 px-1.5 py-0.5 rounded-notch-control text-notch-caption font-semibold tabular-nums flex-none cursor-pointer ${dueStateClass}`}
                    >
                      {t.repeat ? (
                        <Repeat className="size-2.5" />
                      ) : (
                        <Clock className="size-2.5" />
                      )}
                      <span>
                        {formatDueLabel(t.due, now, settings.clock24h)}
                      </span>
                      {t.lateMin != null && !t.power && (
                        <Flag className="size-2.5 opacity-75" />
                      )}
                    </button>
                  )}

                  {t.done && !isTrash && (t.repeated || t.autoDone) && (
                    <span
                      title={
                        t.autoDone
                          ? "Auto-completed after deadline"
                          : "Repeating task: next occurrence created"
                      }
                      className="text-notch-dim"
                    >
                      <Repeat className="size-3" />
                    </span>
                  )}

                  <span className="text-notch-caption text-notch-dim tabular-nums flex-none">
                    {formatAgo(
                      isTrash
                        ? t.deletedAt
                        : t.done
                          ? t.doneAt
                          : t.created,
                      now,
                    )}
                  </span>

                  {!isTrash ? (
                    <div className="flex items-center gap-0.5 flex-none">
                      {!t.done && (
                        <IconButton
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPicker(t.id);
                          }}
                          title="Set due time"
                          className="due-trigger-btn opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Clock className="size-3" />
                        </IconButton>
                      )}
                      <IconButton
                        size="sm"
                        tone="danger"
                        onClick={() => demoActions.deleteTodo(t.id)}
                        title="Move to Trash"
                        className="opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </IconButton>
                      <IconButton
                        size="sm"
                        onClick={() => setExpandedId(isOpen ? null : t.id)}
                        title={
                          isOpen
                            ? "Hide details"
                            : "Details, steps, note & rename"
                        }
                        className="cursor-pointer"
                      >
                        {isOpen ? (
                          <ChevronUp className="size-3.5" />
                        ) : (
                          <ChevronDown className="size-3.5" />
                        )}
                      </IconButton>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 flex-none">
                      <PillButton
                        onClick={() => demoActions.restoreTodo(t.id)}
                      >
                        <RotateCcw className="size-3" /> Restore
                      </PillButton>
                      <PillButton
                        onClick={() => demoActions.purgeTodo(t.id)}
                        className="text-notch-red"
                      >
                        <X className="size-3" />
                      </PillButton>
                    </div>
                  )}
                </div>

                {/* Expandable Details */}
                {isOpen && (
                  <div className="ml-8 mr-2 mb-1.5 pl-3 border-l border-notch-border flex flex-col gap-1.5 py-1">
                    <textarea
                      rows={1}
                      value={t.desc ?? ""}
                      maxLength={2000}
                      onChange={(e) =>
                        demoActions.updateTodoDesc(t.id, e.target.value)
                      }
                      placeholder="Add details…"
                      className="w-full px-1.5 py-1 rounded-notch-control bg-transparent hover:bg-notch-faint focus:bg-notch-faint text-notch-sm text-notch-text placeholder:text-notch-dim outline-none resize-none"
                    />

                    {(t.steps ?? []).map((st) => (
                      <div
                        key={st.id}
                        className="group/step flex items-center gap-2 px-1 py-0.5 rounded-notch-control hover:bg-notch-faint text-notch-sm"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            demoActions.toggleTodoStep(t.id, st.id)
                          }
                          className={`size-3.5 rounded-notch-micro border grid place-items-center flex-none cursor-pointer ${
                            st.done
                              ? "bg-notch-green border-notch-green text-[#08160d]"
                              : "border-notch-fg/40 text-transparent hover:border-notch-blue"
                          }`}
                        >
                          <Check className="size-2.5" />
                        </button>
                        <span
                          className={`flex-1 min-w-0 wrap-break-word ${
                            st.done
                              ? "line-through text-notch-dim"
                              : ""
                          }`}
                        >
                          {st.text}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            demoActions.removeTodoStep(t.id, st.id)
                          }
                          title="Remove step"
                          className="opacity-0 group-hover/step:opacity-100 size-4 rounded-notch-micro grid place-items-center text-notch-dim hover:text-notch-red cursor-pointer"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    ))}

                    <div className="flex items-center gap-1.5 px-1">
                      <Plus className="size-3 text-notch-dim flex-none" />
                      <input
                        value={stepDraftVal}
                        maxLength={200}
                        onChange={(e) =>
                          setStepDrafts((prev) => ({
                            ...prev,
                            [t.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            if (!stepDraftVal.trim()) return;
                            demoActions.addTodoStep(t.id, stepDraftVal);
                            setStepDrafts((prev) => ({
                              ...prev,
                              [t.id]: "",
                            }));
                          }
                        }}
                        placeholder="Add a step (Enter)"
                        className="flex-1 min-w-0 bg-transparent text-notch-sm text-notch-text placeholder:text-notch-dim outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {linkedTitle ? (
                        <div className="inline-flex items-center gap-1">
                          <PillButton
                            size="sm"
                            onClick={() => {
                              if (t.noteId) {
                                demoActions.selectNote(t.noteId);
                                onOpenTab("notes");
                              }
                            }}
                            className="bg-notch-blue/15 text-notch-blue border-notch-blue/30"
                          >
                            <StickyNote className="size-3" />
                            <span className="max-w-[140px] truncate">
                              {linkedTitle}
                            </span>
                          </PillButton>
                          <button
                            type="button"
                            onClick={() => demoActions.setTodoNote(t.id, null)}
                            title="Unlink note"
                            className="size-5 rounded-notch-micro grid place-items-center text-notch-dim hover:text-notch-text hover:bg-notch-fg/10 cursor-pointer"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      ) : (
                        notesModuleOn && (
                          <PillButton
                            size="sm"
                            onClick={() =>
                              setLinkingId(linkingId === t.id ? null : t.id)
                            }
                            className={`td-link-btn ${
                              linkingId === t.id
                                ? "bg-notch-fg/18"
                                : ""
                            }`}
                          >
                            <Link className="size-3" /> Link a note
                          </PillButton>
                        )
                      )}

                      <PillButton
                        size="sm"
                        onClick={() => {
                          setRenamingId(t.id);
                          setRenameDraft(t.text);
                        }}
                      >
                        <Pencil className="size-3" /> Rename
                      </PillButton>

                      {t.due && !t.done && (
                        <PillButton
                          size="sm"
                          onClick={() => demoActions.snoozeTodo(t.id, 15)}
                        >
                          <Clock className="size-3" /> Snooze 15m
                        </PillButton>
                      )}

                      {t.power && (
                        <PillButton
                          size="sm"
                          onClick={() => {
                            if (!t.done) openPicker(t.id);
                          }}
                          className="due-trigger-btn text-notch-red"
                        >
                          <PowerIcon power={t.power} className="size-3" />{" "}
                          {powerLabel(t.power)}
                        </PillButton>
                      )}
                    </div>

                    {linkingId === t.id && (
                      <div className="td-note-pick flex flex-col gap-0.5 max-h-[110px] overflow-y-auto p-1 rounded-notch-input bg-notch-fg/5 border border-notch-border">
                        {sortedNotes.length === 0 ? (
                          <span className="text-notch-xs text-notch-dim px-2 py-1">
                            No notes yet
                          </span>
                        ) : (
                          sortedNotes.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                demoActions.setTodoNote(t.id, n.id);
                                setLinkingId(null);
                              }}
                              className="flex items-center gap-2 px-2 py-1 rounded-notch-control text-left text-notch-sm hover:bg-notch-fg/10 cursor-pointer"
                            >
                              <StickyNote className="size-3 text-notch-dim flex-none" />
                              <span className="truncate">
                                {getNoteTitle(n.id) ?? "New note"}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </ScrollArea>

      {/* Footer matching Poni */}
      <div className="flex items-center justify-between text-notch-xs text-notch-dim flex-none pt-0.5">
        <span>
          {activeItems.length} open · {doneItems.length} done
        </span>
        {(filter === "all" || filter === "done") && doneItems.length > 0 && (
          <PillButton
            size="sm"
            onClick={() => demoActions.clearCompletedTodos()}
          >
            Clear completed
          </PillButton>
        )}
        {filter === "trash" && trashItems.length > 0 && (
          <PillButton
            size="sm"
            onClick={() => demoActions.emptyTodoTrash()}
            className="text-notch-red"
          >
            Empty Trash
          </PillButton>
        )}
      </div>
    </div>
  );
}
