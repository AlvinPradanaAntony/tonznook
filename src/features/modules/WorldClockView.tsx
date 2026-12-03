import { useEffect, useMemo, useState } from "react";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { updateSettings, useSettings } from "../../settings/store";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  Sun,
  X,
} from "../../ui/icons";
import { Field, ScrollArea } from "../../ui/primitives";

const CURATED_CITIES: ReadonlyArray<readonly [string, string]> = [
  ["Jakarta", "Asia/Jakarta"],
  ["Bandung", "Asia/Jakarta"],
  ["Surabaya", "Asia/Jakarta"],
  ["Bali", "Asia/Makassar"],
  ["Singapore", "Asia/Singapore"],
  ["Kuala Lumpur", "Asia/Kuala_Lumpur"],
  ["Bangkok", "Asia/Bangkok"],
  ["Ho Chi Minh City", "Asia/Ho_Chi_Minh"],
  ["Manila", "Asia/Manila"],
  ["Hong Kong", "Asia/Hong_Kong"],
  ["Taipei", "Asia/Taipei"],
  ["Beijing", "Asia/Shanghai"],
  ["Seoul", "Asia/Seoul"],
  ["Tokyo", "Asia/Tokyo"],
  ["New Delhi", "Asia/Kolkata"],
  ["Mumbai", "Asia/Kolkata"],
  ["Dhaka", "Asia/Dhaka"],
  ["Kathmandu", "Asia/Kathmandu"],
  ["Dubai", "Asia/Dubai"],
  ["Riyadh", "Asia/Riyadh"],
  ["Mecca", "Asia/Riyadh"],
  ["Istanbul", "Europe/Istanbul"],
  ["London", "Europe/London"],
  ["Paris", "Europe/Paris"],
  ["Berlin", "Europe/Berlin"],
  ["Amsterdam", "Europe/Amsterdam"],
  ["Zurich", "Europe/Zurich"],
  ["Cairo", "Africa/Cairo"],
  ["New York", "America/New_York"],
  ["Chicago", "America/Chicago"],
  ["Denver", "America/Denver"],
  ["Los Angeles", "America/Los_Angeles"],
  ["San Francisco", "America/Los_Angeles"],
  ["Toronto", "America/Toronto"],
  ["São Paulo", "America/Sao_Paulo"],
  ["Sydney", "Australia/Sydney"],
  ["Melbourne", "Australia/Melbourne"],
  ["Auckland", "Pacific/Auckland"],
  ["UTC", "UTC"],
];

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_/]+/g, " ");

function cityOfTz(tz: string): string {
  const part = tz.split("/").pop() ?? tz;
  return part.replace(/_/g, " ");
}

function isValidTz(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

let cachedZones: Array<{ name: string; tz: string; key: string }> | null = null;
function getAllZones(): Array<{ name: string; tz: string; key: string }> {
  if (cachedZones) return cachedZones;
  const out = CURATED_CITIES.filter(([, tz]) => isValidTz(tz)).map(
    ([name, tz]) => ({ name, tz, key: fold(`${name} ${tz}`) }),
  );
  const seenNames = new Set(out.map((z) => fold(z.name)));
  try {
    const intlObj = Intl as unknown as {
      supportedValuesOf?: (key: string) => string[];
    };
    const supported = intlObj.supportedValuesOf?.("timeZone") ?? [];
    for (const tz of supported) {
      if (!tz.includes("/") || /^Etc\//.test(tz)) continue;
      const name = cityOfTz(tz);
      if (seenNames.has(fold(name))) continue;
      seenNames.add(fold(name));
      out.push({ name, tz, key: fold(`${name} ${tz}`) });
    }
  } catch {
    // Fallback to curated list only
  }
  cachedZones = out.sort((a, b) => a.name.localeCompare(b.name));
  return cachedZones;
}

function getTzParts(tz: string, ts: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(ts);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = Number(p.value);
  }
  return {
    y: map.year,
    mo: map.month,
    d: map.day,
    h: map.hour % 24,
    mi: map.minute,
  };
}

function getDiffInfo(tz: string, ts: number): { diffMin: number; dayShift: number } {
  const w = getTzParts(tz, ts);
  const loc = new Date(ts);
  const utcAtTz = Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi);
  const roundedLocal = Math.floor(ts / 60_000) * 60_000;
  const diffMin = Math.round((utcAtTz - roundedLocal) / 60_000) + loc.getTimezoneOffset();
  const dayShift = Math.sign(
    Date.UTC(w.y, w.mo - 1, w.d) -
      Date.UTC(loc.getFullYear(), loc.getMonth(), loc.getDate()),
  );
  return { diffMin, dayShift };
}

function formatDiffLabel(diffMin: number, dayShift: number): string {
  let offsetText: string;
  if (diffMin === 0) {
    offsetText = "Same time";
  } else {
    const abs = Math.abs(diffMin);
    const hrs = Math.floor(abs / 60);
    const mins = abs % 60;
    offsetText = `${diffMin > 0 ? "+" : "−"}${hrs}${mins ? `:${String(mins).padStart(2, "0")}` : ""}h`;
  }
  const dayText =
    dayShift > 0 ? "tomorrow" : dayShift < 0 ? "yesterday" : "";
  return dayText ? `${offsetText} · ${dayText}` : offsetText;
}

function formatStripGradient(diffMin: number): string {
  const DAY_MIN = 1440;
  const wrap = (m: number) => ((m % DAY_MIN) + DAY_MIN) % DAY_MIN;
  const up = wrap(360 - diffMin);
  const down = wrap(1080 - diffMin);
  const p = (m: number) => `${((m / DAY_MIN) * 100).toFixed(1)}%`;
  const NIGHT = "#272e5c";
  const DAY = "#bcdcff";
  const stops =
    up < down
      ? [
          `${NIGHT} 0%`,
          `${NIGHT} ${p(up - 30)}`,
          `${DAY} ${p(up + 30)}`,
          `${DAY} ${p(down - 30)}`,
          `${NIGHT} ${p(down + 30)}`,
          `${NIGHT} 100%`,
        ]
      : [
          `${DAY} 0%`,
          `${DAY} ${p(down - 30)}`,
          `${NIGHT} ${p(down + 30)}`,
          `${NIGHT} ${p(up - 30)}`,
          `${DAY} ${p(up + 30)}`,
          `${DAY} 100%`,
        ];
  return `linear-gradient(to right, ${stops.join(", ")})`;
}

export default function WorldClockView(_props: ModuleViewProps) {
  const settings = useSettings();
  const [now, setNow] = useState(() => Date.now());
  const [hoverMinute, setHoverMinute] = useState<number | null>(null);
  const [keepMinute, setKeepMinute] = useState<number | null>(null);
  const [addingCity, setAddingCity] = useState(false);
  const [cityQuery, setCityQuery] = useState("");
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const activePlanMinute = hoverMinute ?? keepMinute;
  const refTs = useMemo(() => {
    if (activePlanMinute === null) return now;
    const d = new Date(now);
    d.setHours(0, activePlanMinute, 0, 0);
    return d.getTime();
  }, [now, activePlanMinute]);

  const localMinsNow =
    new Date(now).getHours() * 60 + new Date(now).getMinutes();
  const markerMins = activePlanMinute ?? localMinsNow;

  const formatTime = (tz: string | undefined, ts: number) =>
    new Date(ts).toLocaleTimeString([], {
      timeZone: tz,
      hour: settings.clock24h ? "2-digit" : "numeric",
      minute: "2-digit",
      hour12: !settings.clock24h,
    });

  const searchResults = useMemo(() => {
    const all = getAllZones();
    const f = fold(cityQuery).trim();
    if (!f) {
      return CURATED_CITIES.slice(0, 6)
        .map(([name, tz]) => ({ name, tz }))
        .filter((z) => !settings.worldClocks.some((w) => w.name === z.name));
    }
    const starts = all.filter((z) => fold(z.name).startsWith(f));
    const contains = all.filter((z) => !starts.includes(z) && z.key.includes(f));
    const list = [...starts, ...contains].slice(0, 6);
    const typed = cityQuery.trim();
    if (
      (/[/]|^utc$/i.test(typed)) &&
      isValidTz(typed) &&
      !list.some((z) => z.tz.toLowerCase() === typed.toLowerCase())
    ) {
      list.unshift({ name: cityOfTz(typed), tz: typed, key: "" });
    }
    return list;
  }, [cityQuery, settings.worldClocks]);

  const rows = [
    {
      name: "Here",
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      here: true,
      clockIdx: -1,
    },
    ...settings.worldClocks.map((c, idx) => ({
      ...c,
      here: false,
      clockIdx: idx,
    })),
  ];

  const moveClock = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= settings.worldClocks.length) return;
    const next = [...settings.worldClocks];
    [next[idx], next[target]] = [next[target], next[idx]];
    updateSettings({ worldClocks: next });
  };

  return (
    <div className="h-full flex flex-col gap-1.5 pt-2">
      {/* Top Planner Header */}
      <div className="grid grid-cols-[1fr_minmax(150px,42%)] gap-3 items-center px-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-notch-xs text-notch-dim truncate">
            {activePlanMinute !== null ? (
              <>
                When it’s{" "}
                <b className="text-notch-orange tabular-nums">
                  {formatTime(undefined, refTs)}
                </b>{" "}
                here
              </>
            ) : (
              "Point or click strips to plan a time"
            )}
          </span>
          {keepMinute !== null && (
            <button
              type="button"
              onClick={() => {
                setKeepMinute(null);
                setHoverMinute(null);
              }}
              className="h-7 px-2 rounded-full bg-notch-faint hover:bg-notch-fg/15 text-notch-caption font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="size-2.5" /> Now
            </button>
          )}
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              disabled={settings.worldClocks.length >= 8}
              onClick={() => {
                setAddingCity((v) => !v);
                setCityQuery("");
              }}
              title={
                settings.worldClocks.length >= 8
                  ? "Up to 8 cities"
                  : "Add city"
              }
              className="size-6 rounded-notch-control bg-notch-faint hover:bg-notch-fg/15 disabled:opacity-40 grid place-items-center cursor-pointer"
            >
              <Plus className="size-3" />
            </button>
            {settings.worldClocks.length > 0 && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                title={editing ? "Done" : "Edit places"}
                className={`size-6 rounded-notch-control grid place-items-center cursor-pointer ${
                  editing
                    ? "bg-notch-blue text-white"
                    : "bg-notch-faint text-notch-dim hover:text-notch-text"
                }`}
              >
                {editing ? (
                  <Check className="size-3" />
                ) : (
                  <Pencil className="size-3" />
                )}
              </button>
            )}
          </div>
        </div>

        <div className="flex justify-between px-4 text-notch-2xs text-notch-dim tabular-nums">
          {!editing && (
            <>
              <span>06</span>
              <span>12</span>
              <span>18</span>
            </>
          )}
        </div>
      </div>

      {/* Add City Search + Suggestions */}
      {addingCity && (
        <div className="px-2 pb-1 flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <Field
              autoFocus
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              placeholder="Search city or timezone (e.g. Tokyo, Europe/Paris)…"
              className="flex-1 h-7"
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchResults[0]) {
                  e.preventDefault();
                  const pick = searchResults[0];
                  updateSettings({
                    worldClocks: [
                      ...settings.worldClocks,
                      { name: pick.name, tz: pick.tz },
                    ].slice(0, 8),
                  });
                  setAddingCity(false);
                } else if (e.key === "Escape") {
                  e.stopPropagation();
                  setAddingCity(false);
                }
              }}
            />
            <button
              type="button"
              onClick={() => setAddingCity(false)}
              className="size-6 rounded-notch-control bg-notch-faint grid place-items-center text-notch-dim hover:text-notch-text cursor-pointer"
            >
              <X className="size-3" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {searchResults.map((c) => (
              <button
                key={`${c.name}-${c.tz}`}
                type="button"
                onClick={() => {
                  updateSettings({
                    worldClocks: [
                      ...settings.worldClocks,
                      { name: c.name, tz: c.tz },
                    ].slice(0, 8),
                  });
                  setAddingCity(false);
                }}
                className="px-2 h-6 rounded-notch-control bg-notch-faint hover:bg-notch-fg/15 text-notch-xs font-semibold cursor-pointer"
              >
                + {c.name}{" "}
                <span className="text-notch-2xs font-normal text-notch-dim">
                  {c.tz.split("/")[0]}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Clock Rows */}
      <ScrollArea className="flex-1 min-h-0 flex flex-col gap-1 pr-1">
        {rows.map((r, idx) => {
          const parts = getTzParts(r.tz, refTs);
          const night = parts.h < 6 || parts.h >= 18;
          const { diffMin, dayShift } = r.here
            ? { diffMin: 0, dayShift: 0 }
            : getDiffInfo(r.tz, refTs);
          const diffLabel = r.here
            ? cityOfTz(r.tz)
            : formatDiffLabel(diffMin, dayShift);

          return (
            <div
              key={`${r.tz}-${idx}`}
              className={`group grid grid-cols-[16px_minmax(0,1fr)_auto_minmax(150px,42%)] items-center gap-2.5 px-2 py-1.5 rounded-notch-input ${
                r.here
                  ? "bg-notch-fg/10"
                  : "bg-notch-fg/5"
              }`}
            >
              <span className="grid place-items-center">
                {night ? (
                  <Moon className="size-3 text-[#a9b6ff]" />
                ) : (
                  <Sun className="size-3 text-notch-yellow" />
                )}
              </span>

              <div className="min-w-0 leading-tight">
                {editing && !r.here ? (
                  <input
                    type="text"
                    defaultValue={r.name}
                    maxLength={30}
                    onBlur={(e) => {
                      const nextName =
                        e.target.value.trim().slice(0, 30) || cityOfTz(r.tz);
                      const next = settings.worldClocks.map((w, wi) =>
                        wi === r.clockIdx ? { ...w, name: nextName } : w,
                      );
                      updateSettings({ worldClocks: next });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    className="w-full h-5 px-1 rounded bg-notch-fg/10 text-notch-base font-semibold outline-none"
                  />
                ) : (
                  <b className="block text-notch-base font-semibold truncate">
                    {r.name}
                  </b>
                )}
                <small className="block text-notch-2xs text-notch-dim truncate">
                  {diffLabel}
                </small>
              </div>

              <span
                className={`text-notch-lg font-bold tabular-nums tracking-tight ${
                  activePlanMinute !== null ? "text-notch-orange" : ""
                }`}
              >
                {formatTime(r.tz, refTs)}
              </span>

              {editing && !r.here ? (
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    disabled={r.clockIdx <= 0}
                    onClick={() => moveClock(r.clockIdx, -1)}
                    title="Move up"
                    className="size-6 rounded-notch-control bg-notch-faint disabled:opacity-35 grid place-items-center cursor-pointer"
                  >
                    <ArrowUp className="size-3" />
                  </button>
                  <button
                    type="button"
                    disabled={r.clockIdx >= settings.worldClocks.length - 1}
                    onClick={() => moveClock(r.clockIdx, 1)}
                    title="Move down"
                    className="size-6 rounded-notch-control bg-notch-faint disabled:opacity-35 grid place-items-center cursor-pointer"
                  >
                    <ArrowDown className="size-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = settings.worldClocks.filter(
                        (_, wi) => wi !== r.clockIdx,
                      );
                      updateSettings({ worldClocks: next });
                      if (next.length === 0) setEditing(false);
                    }}
                    title="Remove"
                    className="size-6 rounded-notch-control bg-notch-faint text-notch-red grid place-items-center cursor-pointer"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <div
                    onMouseMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const frac = Math.max(
                        0,
                        Math.min(1, (e.clientX - rect.left) / rect.width),
                      );
                      setHoverMinute(Math.round((frac * 1440) / 15) * 15);
                    }}
                    onMouseLeave={() => setHoverMinute(null)}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const frac = Math.max(
                        0,
                        Math.min(1, (e.clientX - rect.left) / rect.width),
                      );
                      setKeepMinute(Math.round((frac * 1440) / 15) * 15);
                    }}
                    className="relative flex-1 h-4 rounded-notch-micro cursor-crosshair ring-1 ring-notch-fg/10"
                    style={{ background: formatStripGradient(diffMin) }}
                  >
                    <span
                      className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-white shadow"
                      style={{ left: `${(localMinsNow / 1440) * 100}%` }}
                    />
                    {activePlanMinute !== null && (
                      <span
                        className="absolute -top-1 -bottom-1 w-1 -ml-px bg-notch-orange rounded-full shadow"
                        style={{ left: `${(markerMins / 1440) * 100}%` }}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </ScrollArea>
    </div>
  );
}
