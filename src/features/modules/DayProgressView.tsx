import { useEffect, useState } from "react";
import { useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { useSettings } from "../../settings/store";
import { Check, Clock } from "../../ui/icons";
import { BarTrack, Card, CardTitle } from "../../ui/primitives";

function periodFraction(kind: "week" | "month" | "year"): number {
  const now = new Date();
  let start: Date;
  let end: Date;
  if (kind === "week") {
    start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    end = new Date(start);
    end.setDate(end.getDate() + 7);
  } else if (kind === "month") {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  } else {
    start = new Date(now.getFullYear(), 0, 1);
    end = new Date(now.getFullYear() + 1, 0, 1);
  }
  return Math.max(
    0,
    Math.min(1, (now.getTime() - start.getTime()) / (end.getTime() - start.getTime())),
  );
}

export default function DayProgressView(_props: ModuleViewProps) {
  const settings = useSettings();
  const { data } = useDemoStore();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const atHhMm = (hhmm: string) => {
    const [h, m] = (hhmm || "07:00").split(":").map(Number);
    const d = new Date(now);
    d.setHours(h || 0, m || 0, 0, 0);
    return d.getTime();
  };

  const wake = atHhMm(settings.wakeTime);
  let bed = atHhMm(settings.bedTime);
  if (bed <= wake) bed += 86_400_000;

  const span = bed - wake;
  const frac = Math.max(0, Math.min(1, (now - wake) / span));
  const leftMs = Math.max(0, bed - now);
  const leftH = Math.floor(leftMs / 3_600_000);
  const leftM = Math.floor((leftMs % 3_600_000) / 60_000);
  const toX = (ts: number) =>
    Math.max(0, Math.min(100, ((ts - wake) / span) * 100));

  const evs = data.events.filter(
    (e) => !e.allDay && e.end > wake && e.start < bed,
  );
  const doneTasks = data.todo.filter(
    (t) => !t.deletedAt && t.done && t.doneAt && t.doneAt >= wake && t.doneAt <= bed,
  );
  const upcoming = evs.filter((e) => e.end > now).slice(0, 3);

  const ticks: number[] = [];
  for (
    let t = Math.ceil(wake / 3_600_000) * 3_600_000;
    t <= bed;
    t += 3 * 3_600_000
  ) {
    ticks.push(t);
  }

  return (
    <div className="h-full flex flex-col gap-2.5 pt-2">
      {/* Header */}
      <div className="flex items-baseline gap-2.5">
        <span className="text-notch-kpi font-bold leading-none tabular-nums">
          {Math.round(frac * 100)}%
        </span>
        <span className="text-notch-base text-notch-dim">
          of your day ·{" "}
          {leftMs > 0 ? (
            <>
              <b className="text-notch-text tabular-nums">
                {leftH}h {leftM}m
              </b>{" "}
              until bedtime (
              {new Date(bed).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
              )
            </>
          ) : (
            "Past bedtime"
          )}
        </span>
      </div>

      {/* Wake-to-Bed Timeline */}
      <div className="relative h-[46px] rounded-notch-panel bg-notch-card overflow-hidden">
        <div
          className="absolute inset-y-0 left-0"
          style={{
            width: `${frac * 100}%`,
            background:
              "linear-gradient(90deg, rgba(10,132,255,0.15), rgba(10,132,255,0.34))",
          }}
        />
        {evs.map((e) => {
          const leftPct = toX(e.start);
          const widthPct = Math.min(
            100 - leftPct,
            Math.max(2, toX(e.end) - leftPct),
          );
          return (
            <div
              key={e.id}
              title={e.title}
              className="absolute top-2 h-4 rounded-notch-micro px-1 text-notch-micro font-semibold leading-4 text-black truncate opacity-90"
              style={{
                left: `${leftPct}%`,
                width: `${widthPct}%`,
                backgroundColor: e.color,
              }}
            >
              {e.title}
            </div>
          );
        })}
        {doneTasks.map((t) => (
          <div
            key={t.id}
            title={`Done: ${t.text}`}
            className="absolute bottom-1.5 -ml-1.5 size-3 rounded-full bg-notch-elevated border-notch-active border-notch-green text-notch-green grid place-items-center"
            style={{ left: `${toX(t.doneAt ?? now)}%` }}
          >
            <Check className="size-2" />
          </div>
        ))}
        <div
          className="absolute inset-y-0 w-0.5 bg-notch-text shadow-[0_0_8px_rgba(255,255,255,0.75)]"
          style={{ left: `${frac * 100}%` }}
        />
      </div>

      {/* Hour Ticks */}
      <div className="relative h-3 text-notch-micro text-notch-dim tabular-nums">
        {ticks.map((t) => (
          <span
            key={t}
            className="absolute -translate-x-1/2"
            style={{ left: `${toX(t)}%` }}
          >
            {new Date(t).getHours()}:00
          </span>
        ))}
      </div>

      {/* Bottom Cards + Coming Up */}
      <div className="flex-1 min-h-0 flex gap-3">
        <div className="w-[320px] flex-none grid grid-cols-3 gap-2">
          {(["week", "month", "year"] as const).map((k) => {
            const pct = Math.round(periodFraction(k) * 100);
            return (
              <Card key={k} className="flex flex-col justify-center gap-1.5">
                <CardTitle>{k}</CardTitle>
                <b className="text-notch-lg font-bold tabular-nums leading-none">
                  {pct}%
                </b>
                <BarTrack percent={pct} />
              </Card>
            );
          })}
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-1 justify-center">
          <div className="text-notch-caption font-semibold uppercase tracking-wider text-notch-dim flex items-center gap-1.5">
            <Clock className="size-3" /> Coming up
          </div>
          {upcoming.length === 0 ? (
            <span className="text-notch-xs text-notch-dim">
              Nothing else scheduled today
            </span>
          ) : (
            upcoming.map((e) => (
              <div
                key={e.id}
                className="flex items-center gap-2 text-notch-sm min-w-0"
              >
                <span
                  className="size-1.5 rounded-full flex-none"
                  style={{ backgroundColor: e.color }}
                />
                <span className="text-notch-dim tabular-nums flex-none">
                  {new Date(e.start).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                <span className="truncate">{e.title}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
