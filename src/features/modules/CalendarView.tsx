import { useMemo, useState } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { DemoCalendarEvent } from "../../demo/fixtures";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { openExternal } from "../../platform/windowBridge";
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from "../../ui/icons";
import { Field, PillButton, ScrollArea } from "../../ui/primitives";

const EVENT_COLORS = [
  "#0a84ff",
  "#30d158",
  "#ff9f0a",
  "#ff453a",
  "#bf5af2",
];

function startOfDayTs(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function toHhMm(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export default function CalendarView({ onOpenTab }: ModuleViewProps) {
  const { data } = useDemoStore();
  const [todayTs] = useState(() => startOfDayTs(new Date()));
  const [cursorMonth, setCursorMonth] = useState(() => {
    const d = new Date(todayTs);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDayTs, setSelectedDayTs] = useState(todayTs);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [formState, setFormState] = useState<{
    open: boolean;
    editId: string | null;
    title: string;
    time: string;
    durationMin: number;
    location: string;
    color: string;
  }>({
    open: false,
    editId: null,
    title: "",
    time: "15:00",
    durationMin: 60,
    location: "",
    color: "#0a84ff",
  });

  const selectedEvent: DemoCalendarEvent | null = useMemo(
    () => data.events.find((e) => e.id === selectedEventId) ?? null,
    [data.events, selectedEventId],
  );

  const timedTodos = useMemo(
    () =>
      data.todo
        .filter((t) => Boolean(t.due) && !t.deletedAt)
        .sort((a, b) => (a.due ?? 0) - (b.due ?? 0)),
    [data.todo],
  );

  const gridDays = useMemo(() => {
    const year = cursorMonth.getFullYear();
    const month = cursorMonth.getMonth();
    const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
    const start = new Date(year, month, 1 - firstDow);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const ts = startOfDayTs(d);
      const dayEnd = ts + 86_400_000 - 1;
      const dots = data.events
        .filter((ev) => ev.end >= ts && ev.start <= dayEnd)
        .map((ev) => ev.color)
        .slice(0, 3);
      const hasOpenTodo = timedTodos.some(
        (t) => !t.done && (t.due ?? 0) >= ts && (t.due ?? 0) <= dayEnd,
      );
      return {
        ts,
        dayNum: d.getDate(),
        inMonth: d.getMonth() === month,
        isToday: ts === todayTs,
        dots,
        hasOpenTodo,
      };
    });
  }, [cursorMonth, data.events, timedTodos, todayTs]);

  const dayEvents = useMemo(() => {
    const end = selectedDayTs + 86_400_000 - 1;
    return data.events
      .filter((ev) => ev.end >= selectedDayTs && ev.start <= end)
      .sort(
        (a, b) =>
          Number(Boolean(b.allDay)) - Number(Boolean(a.allDay)) ||
          a.start - b.start,
      );
  }, [data.events, selectedDayTs]);

  const dayTodos = useMemo(() => {
    const end = selectedDayTs + 86_400_000 - 1;
    return timedTodos.filter(
      (t) => (t.due ?? 0) >= selectedDayTs && (t.due ?? 0) <= end,
    );
  }, [selectedDayTs, timedTodos]);

  const openCreateForm = () => {
    setConfirmDelete(false);
    setFormState({
      open: true,
      editId: null,
      title: "",
      time: "15:00",
      durationMin: 60,
      location: "",
      color: "#0a84ff",
    });
  };

  const openEditForm = (ev: DemoCalendarEvent) => {
    setConfirmDelete(false);
    setFormState({
      open: true,
      editId: ev.id,
      title: ev.title,
      time: toHhMm(ev.start),
      durationMin: Math.max(15, Math.round((ev.end - ev.start) / 60_000)),
      location: ev.location ?? "",
      color: ev.color || "#0a84ff",
    });
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const title = formState.title.trim();
    if (!title) return;
    const [rawH, rawM] = formState.time.split(":").map(Number);
    const hh = Number.isFinite(rawH) ? rawH : 12;
    const mm = Number.isFinite(rawM) ? rawM : 0;
    const baseDay = selectedEvent && formState.editId
      ? startOfDayTs(new Date(selectedEvent.start))
      : selectedDayTs;
    const d = new Date(baseDay);
    d.setHours(hh, mm, 0, 0);
    const start = d.getTime();
    const end = start + Math.max(15, formState.durationMin) * 60_000;

    if (formState.editId) {
      demoActions.updateEvent(formState.editId, {
        title,
        start,
        end,
        location: formState.location.trim() || undefined,
        color: formState.color,
      });
    } else {
      const id = demoActions.addEvent({
        title,
        start,
        end,
        color: formState.color,
        location: formState.location.trim() || undefined,
        allDay: false,
        source: "Personal",
      });
      setSelectedEventId(id);
    }
    setFormState((s) => ({ ...s, open: false, editId: null }));
  };

  return (
    <div className="h-full flex gap-3 pt-2">
      {/* Left Month Grid */}
      <div className="w-[248px] flex-none flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-base font-bold">
            {cursorMonth.toLocaleDateString([], {
              month: "long",
              year: "numeric",
            })}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCursorMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                setSelectedDayTs(startOfDayTs(now));
                setSelectedEventId(null);
                setFormState((s) => ({ ...s, open: false }));
              }}
              className="px-2 h-6 rounded-notch-control bg-notch-faint text-notch-caption font-semibold hover:bg-notch-fg/15 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() =>
                setCursorMonth(
                  (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1),
                )
              }
              className="size-6 rounded-notch-control bg-notch-faint grid place-items-center text-notch-dim hover:text-notch-text cursor-pointer"
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setCursorMonth(
                  (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1),
                )
              }
              className="size-6 rounded-notch-control bg-notch-faint grid place-items-center text-notch-dim hover:text-notch-text cursor-pointer"
            >
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 text-center text-notch-micro font-bold uppercase text-notch-dim">
          {["M", "T", "W", "T", "F", "S", "S"].map((w, i) => (
            <span key={i}>{w}</span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-0.5 flex-1">
          {gridDays.map((cell) => {
            const sel = cell.ts === selectedDayTs;
            return (
              <button
                key={cell.ts}
                type="button"
                onClick={() => {
                  setSelectedDayTs(cell.ts);
                  setSelectedEventId(null);
                  setConfirmDelete(false);
                  setFormState((s) => ({ ...s, open: false }));
                }}
                className={`rounded-notch-control flex flex-col items-center justify-center text-notch-xs font-semibold transition-colors cursor-pointer ${
                  sel
                    ? cell.isToday
                      ? "bg-notch-red text-white"
                      : "bg-notch-fg/15 text-notch-text"
                    : cell.isToday
                      ? "text-notch-red hover:bg-notch-faint"
                      : cell.inMonth
                        ? "hover:bg-notch-faint"
                        : "text-notch-dim opacity-45 hover:bg-notch-faint"
                }`}
              >
                <span>{cell.dayNum}</span>
                <span className="flex gap-0.5 h-1 mt-0.5">
                  {cell.dots.map((col, idx) => (
                    <span
                      key={idx}
                      className="size-1 rounded-full"
                      style={{
                        backgroundColor:
                          sel && cell.isToday ? "#ffffff" : col,
                      }}
                    />
                  ))}
                  {cell.hasOpenTodo && (
                    <span
                      className="size-1 rounded-full"
                      style={{
                        backgroundColor:
                          sel && cell.isToday ? "#ffffff" : "#ff9f0a",
                      }}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Day Agenda / Event Detail / Editor */}
      <div className="flex-1 min-w-0 border-l border-notch-fg/8 pl-3 flex flex-col gap-2">
        {formState.open ? (
          <form
            onSubmit={handleSaveForm}
            className="flex-1 rounded-notch-card bg-notch-card p-2.5 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-notch-base font-bold">
                {formState.editId ? "Edit Event" : "New Event"}
              </span>
              <PillButton
                variant="ghost"
                onClick={() =>
                  setFormState((s) => ({ ...s, open: false, editId: null }))
                }
              >
                Cancel
              </PillButton>
            </div>
            <Field
              value={formState.title}
              onChange={(e) =>
                setFormState((s) => ({ ...s, title: e.target.value }))
              }
              placeholder="Event title"
              autoFocus
            />
            <div className="flex gap-1.5 items-center">
              <Field
                type="time"
                value={formState.time}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, time: e.target.value }))
                }
                className="w-26"
              />
              <select
                value={formState.durationMin}
                onChange={(e) =>
                  setFormState((s) => ({
                    ...s,
                    durationMin: Number(e.target.value),
                  }))
                }
                className="h-9 px-2 rounded-notch-input bg-notch-faint border border-notch-border text-notch-xs font-semibold outline-none"
              >
                {[30, 45, 60, 90, 120].map((m) => (
                  <option key={m} value={m} className="text-black">
                    {m}m
                  </option>
                ))}
              </select>
              <Field
                value={formState.location}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, location: e.target.value }))
                }
                placeholder="Location (optional)"
                className="flex-1 min-w-0"
              />
            </div>
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-1.5">
                {EVENT_COLORS.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setFormState((s) => ({ ...s, color: col }))}
                    className={`size-4 rounded-full cursor-pointer ${
                      formState.color === col ? "ring-2 ring-white/80" : "opacity-75"
                    }`}
                    style={{ backgroundColor: col }}
                  />
                ))}
              </div>
              <PillButton type="submit" variant="primary">
                Save Event
              </PillButton>
            </div>
          </form>
        ) : selectedEvent ? (
          <div className="flex-1 rounded-notch-card bg-notch-card p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setSelectedEventId(null);
                  setConfirmDelete(false);
                }}
                className="inline-flex items-center gap-1 text-notch-sm font-semibold text-notch-dim hover:text-notch-text cursor-pointer"
              >
                <ChevronLeft className="size-3.5" /> Back
              </button>
              <span className="inline-flex items-center gap-1.5 text-notch-xs text-notch-dim">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: selectedEvent.color }}
                />
                {selectedEvent.source || "Calendar"}
              </span>
            </div>

            <div className="bidi-plain text-notch-lg font-semibold leading-snug">
              {selectedEvent.title}
            </div>
            <div className="text-notch-sm text-notch-dim tabular-nums">
              {selectedEvent.allDay
                ? "All day"
                : `${new Date(selectedEvent.start).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })} – ${new Date(selectedEvent.end).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}`}
              {selectedEvent.location ? ` · ${selectedEvent.location}` : ""}
            </div>
            {selectedEvent.description && (
              <p className="text-notch-sm text-notch-dim leading-relaxed">
                {selectedEvent.description}
              </p>
            )}
            <div className="mt-auto flex items-center flex-wrap gap-1.5">
              {selectedEvent.joinUrl && (
                <>
                  <PillButton
                    variant="primary"
                    onClick={() => void openExternal(selectedEvent.joinUrl!)}
                  >
                    <ExternalLink className="size-3" /> Join Meeting
                  </PillButton>
                  <PillButton
                    onClick={() => {
                      void navigator.clipboard?.writeText(selectedEvent.joinUrl!);
                      demoActions.showToast("Meeting link copied", selectedEvent.joinUrl);
                    }}
                    title="Copy meeting link"
                  >
                    <Copy className="size-3" />
                  </PillButton>
                </>
              )}
              {selectedEvent.location && (
                <PillButton
                  onClick={() => {
                    const loc = selectedEvent.location!;
                    if (/^https?:\/\//i.test(loc)) {
                      void openExternal(loc);
                    } else {
                      void navigator.clipboard?.writeText(loc);
                      demoActions.showToast("Location copied", loc);
                    }
                  }}
                >
                  <MapPin className="size-3" />{" "}
                  {/^https?:\/\//i.test(selectedEvent.location) ? "Open" : "Copy"}
                </PillButton>
              )}
              <PillButton onClick={() => openEditForm(selectedEvent)}>
                <Pencil className="size-3" /> Edit
              </PillButton>
              {confirmDelete ? (
                <PillButton
                  variant="danger"
                  className="ml-auto"
                  onClick={() => {
                    demoActions.deleteEvent(selectedEvent.id);
                    setSelectedEventId(null);
                    setConfirmDelete(false);
                  }}
                >
                  Confirm delete
                </PillButton>
              ) : (
                <PillButton
                  variant="danger"
                  className="ml-auto"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 className="size-3" /> Delete
                </PillButton>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="text-notch-base font-semibold">
                {new Date(selectedDayTs).toLocaleDateString([], {
                  weekday: "long",
                  month: "short",
                  day: "numeric",
                })}
              </span>
              <button
                type="button"
                onClick={openCreateForm}
                title="Add Event"
                className="size-6 rounded-notch-control bg-notch-faint hover:bg-notch-fg/15 grid place-items-center cursor-pointer"
              >
                <Plus className="size-3.5" />
              </button>
            </div>

            <ScrollArea className="flex-1 min-h-0 flex flex-col gap-1">
              {dayEvents.length === 0 && dayTodos.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5 py-6 text-notch-dim">
                  <CalendarIcon className="size-6 opacity-60" />
                  <span className="text-notch-base">No events or tasks on this day</span>
                </div>
              ) : (
                <>
                  {dayEvents.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        setSelectedEventId(ev.id);
                        setConfirmDelete(false);
                      }}
                      className="flex gap-2.5 p-2 rounded-notch-input hover:bg-notch-faint text-left transition-colors cursor-pointer"
                    >
                      <span
                        className="w-1 rounded-full flex-none"
                        style={{ backgroundColor: ev.color }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="bidi-plain block text-notch-base font-semibold truncate">
                          {ev.title}
                        </span>
                        <span className="block text-notch-xs text-notch-dim tabular-nums">
                          {ev.allDay
                            ? "All day"
                            : `${new Date(ev.start).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })} – ${new Date(ev.end).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}`}
                          {ev.location ? ` · ${ev.location}` : ""}
                        </span>
                      </span>
                    </button>
                  ))}

                  {dayTodos.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-notch-input hover:bg-notch-faint"
                    >
                      <button
                        type="button"
                        onClick={() => demoActions.toggleTodo(t.id)}
                        className={`size-5 rounded-full border-notch-active flex-none grid place-items-center cursor-pointer ${
                          t.done
                            ? "bg-notch-blue border-notch-blue text-white"
                            : "border-notch-orange text-transparent hover:bg-notch-orange/15"
                        }`}
                      >
                        <Check className="size-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTab("todo")}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <span
                          className={`bidi-plain block text-notch-base font-medium truncate ${
                            t.done ? "line-through text-notch-dim" : ""
                          }`}
                        >
                          {t.text}
                        </span>
                        <span className="inline-flex items-center gap-1 text-notch-caption text-notch-orange tabular-nums">
                          <Clock className="size-2.5" />
                          {new Date(t.due!).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          · Todo
                        </span>
                      </button>
                    </div>
                  ))}
                </>
              )}
            </ScrollArea>
          </>
        )}
      </div>
    </div>
  );
}
