import { useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { updateSettings, useSettings } from "../../settings/store";
import { Droplet, Gauge, Sun, WeatherIcon, weatherLabel, Wind } from "../../ui/icons";

function skyGradient(code: number, day: boolean): string {
  if (!day) {
    return "linear-gradient(160deg, #0b1026 0%, #1b2450 55%, #2c2f5e 100%)";
  }
  if (code === 0 || code === 1) {
    return "linear-gradient(160deg, #1e6fd9 0%, #3d8ef0 50%, #7cb8f7 100%)";
  }
  if (code === 2) {
    return "linear-gradient(160deg, #3a75c4 0%, #6b9bd6 55%, #a4c3e8 100%)";
  }
  if (code === 3 || code === 45 || code === 48) {
    return "linear-gradient(160deg, #4b5563 0%, #6b7280 55%, #9ca3af 100%)";
  }
  if (code >= 95) {
    return "linear-gradient(160deg, #1f2937 0%, #374151 50%, #4c1d95 100%)";
  }
  return "linear-gradient(160deg, #334155 0%, #475569 55%, #64748b 100%)";
}

export default function WeatherView(_props: ModuleViewProps) {
  const settings = useSettings();
  const { data } = useDemoStore();
  const w = data.weather;
  const c = w.current;
  const today = w.daily[0];

  const toDisplayTemp = (celsius: number) =>
    settings.weatherUnit === "fahrenheit"
      ? Math.round((celsius * 9) / 5 + 32)
      : Math.round(celsius);

  return (
    <div
      className="relative h-full rounded-notch-card p-3 mt-1.5 flex flex-col gap-2.5 overflow-hidden text-white"
      style={{ background: skyGradient(c.code, c.day) }}
    >
      {/* Top Hero */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <WeatherIcon
            code={c.code}
            day={c.day}
            className="size-10 drop-shadow"
          />
          <button
            type="button"
            onClick={() =>
              updateSettings({
                weatherUnit:
                  settings.weatherUnit === "celsius"
                    ? "fahrenheit"
                    : "celsius",
              })
            }
            title="Switch °C / °F"
            className="text-notch-hero font-bold leading-none tracking-tight tabular-nums cursor-pointer hover:opacity-90"
          >
            {toDisplayTemp(c.temp)}°
            <span className="text-notch-lg font-semibold align-top ml-0.5 opacity-80">
              {settings.weatherUnit === "fahrenheit" ? "F" : "C"}
            </span>
          </button>
          <div className="min-w-0">
            <div className="text-base font-semibold truncate">
              {weatherLabel(c.code)}
            </div>
            <div className="text-notch-xs opacity-85 truncate">
              {w.location.name}, {w.location.country}
            </div>
            <div className="text-notch-caption opacity-80 tabular-nums">
              H {toDisplayTemp(today.max)}° · L {toDisplayTemp(today.min)}° · Feels{" "}
              {toDisplayTemp(c.feels)}°
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-notch-caption flex-none">
          <span className="bg-black/22 rounded-notch-input px-2 py-1 flex items-center gap-1.5">
            <Droplet className="size-3" /> <b>{c.humidity}%</b>
          </span>
          <span className="bg-black/22 rounded-notch-input px-2 py-1 flex items-center gap-1.5">
            <Wind className="size-3" /> <b>{c.wind}</b> km/h
          </span>
          <span className="bg-black/22 rounded-notch-input px-2 py-1 flex items-center gap-1.5">
            <Sun className="size-3" /> UV <b>{c.uv}</b>
          </span>
          <span className="bg-black/22 rounded-notch-input px-2 py-1 flex items-center gap-1.5">
            <Gauge className="size-3" /> <b>{c.pressure}</b> hPa
          </span>
        </div>
      </div>

      {/* Bottom Hourly + 7-Day Strips */}
      <div className="flex-1 min-h-0 flex gap-2.5">
        <div className="@container flex-1 bg-black/20 rounded-notch-panel px-2 py-1.5 flex justify-around items-center">
          {w.hourly.slice(0, 7).map((h, i) => (
            <div
              key={h.time}
              className="flex flex-col items-center justify-between h-full text-notch-caption"
            >
              <span className="opacity-80">
                {i === 0 ? "Now" : `${new Date(h.time).getHours()}:00`}
              </span>
              <WeatherIcon code={h.code} day={h.day} className="size-4" />
              <b className="tabular-nums">{toDisplayTemp(h.temp)}°</b>
              <span className="text-notch-micro text-notch-cyan @max-[240px]:hidden">
                {h.pop >= 20 ? `${h.pop}%` : ""}
              </span>
            </div>
          ))}
        </div>

        <div className="flex-1 bg-black/20 rounded-notch-panel px-2 py-1.5 flex justify-around items-center">
          {w.daily.slice(0, 7).map((d, i) => (
            <div
              key={d.date}
              className="flex flex-col items-center justify-between h-full text-notch-caption"
            >
              <span className="opacity-80">
                {i === 0
                  ? "Today"
                  : new Date(`${d.date}T12:00`).toLocaleDateString([], {
                      weekday: "short",
                    })}
              </span>
              <WeatherIcon code={d.code} day className="size-4" />
              <b className="tabular-nums">{toDisplayTemp(d.max)}°</b>
              <span className="opacity-65 tabular-nums">
                {toDisplayTemp(d.min)}°
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
