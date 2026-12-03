import { useState } from "react";
import { useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { useSettings } from "../../settings/store";
import { Cpu, Sparkles } from "../../ui/icons";

function formatReset(resetsAt: number, now: number): string {
  const diff = Math.max(0, resetsAt - now);
  if (diff < 86_400_000) {
    const h = Math.floor(diff / 3_600_000);
    const m = Math.floor((diff % 3_600_000) / 60_000);
    return `resets in ${h}h ${m}m`;
  }
  return `resets ${new Date(resetsAt).toLocaleDateString([], {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

export default function AiUsageView(_props: ModuleViewProps) {
  const settings = useSettings();
  const { data } = useDemoStore();

  const available: Array<"claude" | "codex"> = [];
  if (settings.aiUsageClaude) available.push("claude");
  if (settings.aiUsageCodex) available.push("codex");
  if (available.length === 0) available.push("claude");

  const [service, setService] = useState<"claude" | "codex">(available[0]);
  const activeKey = available.includes(service) ? service : available[0];
  const d = data.aiUsage[activeKey];
  const now = Date.now();
  const otherKey = available.find((k) => k !== activeKey);

  return (
    <div className="h-full flex flex-col gap-3 pt-2 px-1">
      {/* Header */}
      <div className="flex items-center gap-2">
        <span
          className="size-7 rounded-notch-control grid place-items-center text-white"
          style={{
            backgroundColor: activeKey === "claude" ? "#d97757" : "#3a3a3c",
          }}
        >
          {activeKey === "claude" ? (
            <Sparkles className="size-3" />
          ) : (
            <Cpu className="size-3" />
          )}
        </span>
        <b className="text-notch-lg font-bold">
          {activeKey === "claude" ? "Claude" : "Codex"}
        </b>
        <span className="px-2 py-0.5 rounded-full bg-notch-fg/10 text-notch-2xs font-bold">
          {d.plan}
        </span>

        <span className="ml-auto text-notch-xs text-notch-dim">
          Updated {Math.max(1, Math.round((now - d.updatedAt) / 60_000))}m ago
        </span>

        {otherKey && (
          <button
            type="button"
            onClick={() => setService(otherKey)}
            className="px-2.5 py-1 rounded-notch-input bg-notch-faint hover:bg-notch-fg/15 text-notch-xs font-semibold"
          >
            {otherKey === "claude" ? "‹ Claude" : "Codex ›"}
          </button>
        )}
      </div>

      {/* Quota Rows */}
      <div className="flex-1 flex flex-col justify-center gap-3.5">
        {d.rows.map((r) => {
          const spanMs = r.hours * 3_600_000;
          const timeElapsedFrac = Math.max(
            0,
            Math.min(1, (now - (r.resetsAt - spanMs)) / spanMs),
          );
          const paceOk = r.pct / 100 <= timeElapsedFrac + 0.05;
          const barColor =
            r.pct >= 90
              ? "var(--notch-red)"
              : !paceOk || r.pct >= 70
                ? "var(--notch-orange)"
                : "var(--accent)";

          return (
            <div key={r.kind} className="flex flex-col gap-1">
              <div className="flex items-baseline gap-2 text-notch-base">
                <span className="font-semibold">
                  {r.kind === "session"
                    ? `${r.hours}-hour session`
                    : "This week · all models"}
                </span>
                <span
                  className={`text-notch-xs font-semibold ${
                    paceOk ? "text-notch-green" : "text-notch-orange"
                  }`}
                >
                  ● {paceOk ? "On track" : "Using fast"}
                </span>
                <span className="ml-auto text-notch-xs text-notch-dim tabular-nums">
                  {r.pct}% used · {Math.round(timeElapsedFrac * 100)}% elapsed
                </span>
              </div>

              <div className="relative h-[7px] rounded-notch-micro bg-notch-fg/10">
                <div
                  className="h-full rounded-notch-micro transition-[width] duration-300"
                  style={{
                    width: `${Math.min(100, r.pct)}%`,
                    backgroundColor: barColor,
                  }}
                />
                <div
                  title="Current window time marker"
                  className="absolute top-[-3px] w-0.5 h-4 -ml-px rounded-full bg-notch-text"
                  style={{ left: `${timeElapsedFrac * 100}%` }}
                />
              </div>

              <div className="flex justify-between text-notch-caption text-notch-dim tabular-nums">
                <span>
                  Started{" "}
                  {new Date(r.resetsAt - spanMs).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                <span>{formatReset(r.resetsAt, now)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
