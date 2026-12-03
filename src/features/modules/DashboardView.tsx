import { usePlayback } from "../music/Playback";
import { useEffect, useState } from "react";
import {
  demoActions,
  getPomoRemaining,
  getTimerLeft,
  useDemoStore,
} from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { useSettings, type DashboardWidgetId } from "../../settings/store";
import {
  Bluetooth,
  Calendar,
  Clock,
  CloudSun,
  Coffee,
  Gauge,
  Globe,
  HeartPulse,
  Hourglass,
  Landmark,
  ListChecks,
  Mic,
  MicOff,
  Moon,
  Music,
  Pause,
  Play,
  Quote,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Timer,
  Volume2,
  VolumeX,
  WeatherIcon,
  weatherLabel,
  Wifi,
} from "../../ui/icons";
import { BarTrack, Card, CardTitle, PillButton } from "../../ui/primitives";

const QUOTES: ReadonlyArray<readonly [string, string]> = [
  ["The secret of getting ahead is getting started.", "Mark Twain"],
  ["Well begun is half done.", "Aristotle"],
  ["It does not matter how slowly you go as long as you do not stop.", "Confucius"],
  ["The journey of a thousand miles begins with one step.", "Lao Tzu"],
  ["Waste no more time arguing what a good man should be. Be one.", "Marcus Aurelius"],
  ["Luck is what happens when preparation meets opportunity.", "Seneca"],
  ["Simplicity is the ultimate sophistication.", "Leonardo da Vinci"],
  ["Energy and persistence conquer all things.", "Benjamin Franklin"],
  ["Do what you can, with what you have, where you are.", "Theodore Roosevelt"],
  ["Quality is not an act, it is a habit.", "Aristotle"],
  ["He who has a why to live can bear almost any how.", "Friedrich Nietzsche"],
  ["Little by little, one travels far.", "J. R. R. Tolkien"],
  ["Action is the foundational key to all success.", "Pablo Picasso"],
  ["Sedikit demi sedikit, lama-lama menjadi bukit.", "Peribahasa"],
  ["Berakit-rakit ke hulu, berenang-renang ke tepian.", "Peribahasa"],
];

function fmtWidgetClock(secInput: number): string {
  const sec = Math.max(0, Math.floor(secInput));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

export default function DashboardView({ onOpenTab }: ModuleViewProps) {
  const settings = useSettings();
  const { data } = useDemoStore();
  const { track, active, playing, controls, dispatch } = usePlayback();
  const [now, setNow] = useState(() => Date.now());

  const counting =
    settings.dashboardWidgets.includes("pomodoro") &&
    (data.pomo.running || (data.timer.active && data.timer.running));

  const needsMinuteTick =
    settings.dashboardWidgets.includes("clock") ||
    settings.dashboardWidgets.includes("dayprogress") ||
    settings.dashboardWidgets.includes("world") ||
    settings.dashboardWidgets.includes("nextevent");

  useEffect(() => {
    setNow(Date.now());
    if (!counting && !needsMinuteTick) return;
    const id = window.setInterval(
      () => setNow(Date.now()),
      counting ? 1000 : 30_000,
    );
    return () => window.clearInterval(id);
  }, [counting, needsMinuteTick]);

  const toDisplayTemp = (celsius: number) =>
    settings.weatherUnit === "fahrenheit"
      ? Math.round((celsius * 9) / 5 + 32)
      : Math.round(celsius);

  const renderWidget = (id: DashboardWidgetId, slotIdx: number) => {
    switch (id) {
      case "weather": {
        const today = data.weather.daily[0];
        return (
          <Card
            key={`${id}-${slotIdx}`}
            onClick={() => onOpenTab("weather")}
            className="flex flex-col justify-between gap-1"
          >
            <CardTitle icon={<CloudSun className="size-3" />}>
              {data.weather.location.name}
            </CardTitle>
            <div className="flex items-center gap-2.5 my-0.5">
              <WeatherIcon
                code={data.weather.current.code}
                day={data.weather.current.day}
                className="size-7 text-notch-yellow"
              />
              <span className="text-notch-kpi font-bold leading-none tabular-nums">
                {toDisplayTemp(data.weather.current.temp)}°
              </span>
            </div>
            <div className="text-notch-xs truncate">
              {weatherLabel(data.weather.current.code)}
            </div>
            {today && (
              <div className="text-notch-caption text-notch-dim">
                H {toDisplayTemp(today.max)}° · L {toDisplayTemp(today.min)}°
              </div>
            )}
          </Card>
        );
      }

      case "toggles": {
        const toggles = [
          {
            id: "wifi",
            icon: <Wifi className="size-3.5" />,
            on: data.radios.wifi,
            title: "Wi-Fi",
            act: () => demoActions.toggleRadio("wifi"),
          },
          {
            id: "bt",
            icon: <Bluetooth className="size-3.5" />,
            on: data.radios.bluetooth,
            title: "Bluetooth",
            act: () => demoActions.toggleRadio("bluetooth"),
          },
          {
            id: "keepAwake",
            icon: <Coffee className="size-3.5" />,
            on: data.keepAwake,
            title: "Keep awake",
            act: () => demoActions.toggleKeepAwake(),
          },
          {
            id: "dark",
            icon: <Moon className="size-3.5" />,
            on: data.darkTheme,
            title: "Dark mode",
            act: () => demoActions.toggleDarkTheme(),
          },
          {
            id: "mic",
            icon: data.mic.muted ? (
              <MicOff className="size-3.5" />
            ) : (
              <Mic className="size-3.5" />
            ),
            on: data.mic.muted,
            warn: true,
            title: "Mute microphone",
            act: () => demoActions.toggleMic(),
          },
          {
            id: "mute",
            icon: data.volume.muted ? (
              <VolumeX className="size-3.5" />
            ) : (
              <Volume2 className="size-3.5" />
            ),
            on: data.volume.muted,
            warn: true,
            title: "Mute sound",
            act: () => demoActions.toggleMute(),
          },
        ];
        return (
          <Card key={`${id}-${slotIdx}`} className="flex flex-col gap-2">
            <CardTitle icon={<SlidersHorizontal className="size-3" />}>
              Quick toggles
            </CardTitle>
            <div className="grid grid-cols-3 gap-1.5 flex-1">
              {toggles.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  title={t.title}
                  onClick={t.act}
                  className={`rounded-notch-input grid place-items-center transition active:scale-90 cursor-pointer ${
                    t.on
                      ? t.warn
                        ? "bg-notch-red text-white"
                        : "bg-white text-black"
                      : "bg-notch-faint text-notch-dim hover:text-notch-text"
                  }`}
                >
                  {t.icon}
                </button>
              ))}
            </div>
          </Card>
        );
      }

      case "launcher":
        return (
          <Card key={`${id}-${slotIdx}`} className="flex flex-col gap-1.5">
            <CardTitle>Apps</CardTitle>
            <div className="grid grid-cols-3 gap-1 flex-1 content-start">
              {data.launchers.slice(0, 6).map((app) => (
                <button
                  key={app.name}
                  type="button"
                  onClick={() =>
                    demoActions.showToast("Launched", app.name, "#0a84ff")
                  }
                  className="@container flex flex-col items-center gap-0.5 p-1 rounded-notch-input hover:bg-notch-faint"
                >
                  <img
                    src={app.icon}
                    alt={app.name}
                    className="size-[24px] rounded-notch-control"
                  />
                  <span className="text-notch-micro @min-[64px]:text-notch-2xs text-notch-dim truncate max-w-full">
                    {app.name}
                  </span>
                </button>
              ))}
            </div>
          </Card>
        );

      case "nextevent": {
        const evs = data.events
          .filter((e) => e.end > now && !e.allDay)
          .slice(0, 3);
        return (
          <Card
            key={`${id}-${slotIdx}`}
            onClick={() => onOpenTab("calendar")}
            className="flex flex-col gap-1.5"
          >
            <CardTitle icon={<Calendar className="size-3" />}>
              Up next
            </CardTitle>
            <div className="flex flex-col gap-1 text-notch-xs">
              {evs.length === 0 ? (
                <span className="text-notch-dim">
                  Nothing scheduled
                </span>
              ) : (
                evs.map((e) => (
                  <div key={e.id} className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="size-1.5 rounded-full flex-none"
                      style={{ backgroundColor: e.color }}
                    />
                    <span className="truncate">
                      <b className="tabular-nums mr-1">
                        {new Date(e.start).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </b>
                      {e.title}
                    </span>
                  </div>
                ))
              )}
            </div>
          </Card>
        );
      }

      case "media":
        return (
          <Card key={`${id}-${slotIdx}`} className="flex flex-col gap-1.5">
            <CardTitle icon={<Music className="size-3" />}>
              Now playing
            </CardTitle>
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={track.artwork}
                alt={active ? track.title : "Nothing playing"}
                className="size-9 rounded-notch-input object-cover flex-none"
              />
              <div className="min-w-0">
                <div className="text-notch-sm font-semibold truncate">
                  {track.title}
                </div>
                <div className="text-notch-caption text-notch-dim truncate">
                  {track.artist}
                </div>
              </div>
            </div>
            <div className="mt-auto flex items-center justify-center gap-1">
              <button
                type="button"
                disabled={!controls.previous}
                onClick={() => dispatch({ action: "previous" })}
                className="w-7 h-6 rounded-notch-control grid place-items-center hover:bg-notch-faint"
              >
                <SkipBack className="size-3.5" />
              </button>
              <button
                type="button"
                disabled={!controls.toggle}
                onClick={() => dispatch({ action: "toggle" })}
                className="w-7 h-6 rounded-notch-control grid place-items-center hover:bg-notch-faint"
              >
                {playing ? (
                  <Pause className="size-3.5" />
                ) : (
                  <Play className="size-3.5" />
                )}
              </button>
              <button
                type="button"
                disabled={!controls.next}
                onClick={() => dispatch({ action: "next" })}
                className="w-7 h-6 rounded-notch-control grid place-items-center hover:bg-notch-faint"
              >
                <SkipForward className="size-3.5" />
              </button>
            </div>
          </Card>
        );

      case "todo": {
        const items = data.todo
          .filter((t) => !t.done && !t.deletedAt)
          .slice(0, 3);
        return (
          <Card
            key={`${id}-${slotIdx}`}
            onClick={() => onOpenTab("todo")}
            className="flex flex-col gap-1.5"
          >
            <CardTitle icon={<ListChecks className="size-3" />}>
              Todo
            </CardTitle>
            <div className="flex flex-col gap-1 text-notch-xs">
              {items.map((t) => (
                <div key={t.id} className="truncate">
                  • {t.text}
                </div>
              ))}
            </div>
          </Card>
        );
      }

      case "stats":
        return (
          <Card
            key={`${id}-${slotIdx}`}
            onClick={() => onOpenTab("stats")}
            className="flex flex-col justify-between gap-1.5"
          >
            <CardTitle icon={<Gauge className="size-3" />}>System</CardTitle>
            <div className="space-y-1.5 text-notch-xs">
              <div>
                <div className="flex justify-between mb-0.5">
                  <span className="text-notch-dim">CPU</span>
                  <span className="font-semibold tabular-nums">
                    {data.stats.cpu}%
                  </span>
                </div>
                <BarTrack percent={data.stats.cpu} color="#0a84ff" />
              </div>
              <div>
                <div className="flex justify-between mb-0.5">
                  <span className="text-notch-dim">RAM</span>
                  <span className="font-semibold tabular-nums">
                    {data.stats.memPct}%
                  </span>
                </div>
                <BarTrack percent={data.stats.memPct} color="#30d158" />
              </div>
            </div>
          </Card>
        );

      case "clock":
        return (
          <Card key={`${id}-${slotIdx}`} className="flex flex-col justify-between">
            <CardTitle icon={<Clock className="size-3" />}>
              {new Date(now).toLocaleDateString([], { weekday: "long" })}
            </CardTitle>
            <div className="text-notch-kpi font-bold tracking-tight tabular-nums leading-none">
              {new Date(now).toLocaleTimeString([], {
                hour: settings.clock24h ? "2-digit" : "numeric",
                minute: "2-digit",
                hour12: !settings.clock24h,
              })}
            </div>
            <div className="text-notch-caption text-notch-dim">
              {new Date(now).toLocaleDateString([], {
                day: "numeric",
                month: "long",
              })}
            </div>
          </Card>
        );

      case "pomodoro": {
        const p = data.pomo;
        const t = data.timer;
        if (t.active && !p.running) {
          const tl = getTimerLeft(t, now);
          const pct = t.total > 0 ? (1 - tl / Math.max(1, t.total)) * 100 : 0;
          return (
            <Card
              key={`${id}-${slotIdx}`}
              onClick={() => {
                demoActions.setPomoSubView("timer");
                onOpenTab("pomodoro");
              }}
              className="flex flex-col gap-1.5"
            >
              <CardTitle icon={<Hourglass className="size-3 text-notch-orange" />}>
                Timer
              </CardTitle>
              <div className="text-notch-kpi font-bold leading-none tabular-nums">
                {fmtWidgetClock(Math.ceil(tl / 1000))}
              </div>
              <BarTrack percent={pct} color="#ff9f0a" />
              <div className="mt-auto">
                <PillButton
                  onClick={(e) => {
                    e.stopPropagation();
                    demoActions.toggleTimer();
                  }}
                >
                  {t.running ? (
                    <Pause className="size-3 fill-current" />
                  ) : (
                    <Play className="size-3 fill-current" />
                  )}
                  <span>{t.running ? "Pause" : "Resume"}</span>
                </PillButton>
              </div>
            </Card>
          );
        }
        const rem = getPomoRemaining(p, now);
        const pct = p.total > 0 ? (1 - rem / Math.max(1, p.total)) * 100 : 0;
        const isWork = p.phase === "work";
        return (
          <Card
            key={`${id}-${slotIdx}`}
            onClick={() => {
              demoActions.setPomoSubView("pomodoro");
              onOpenTab("pomodoro");
            }}
            className="flex flex-col gap-1.5"
          >
            <div className="flex items-center justify-between gap-1 text-notch-caption font-semibold uppercase tracking-[0.04em] text-notch-dim">
              <span className="inline-flex items-center gap-1.5 truncate">
                <Timer className="size-3 flex-none" />
                <span>{isWork ? "Focus" : "Break"}</span>
              </span>
              {t.active && t.running && (
                <span className="inline-flex items-center gap-1 text-notch-2xs tabular-nums normal-case text-notch-orange">
                  <Hourglass className="size-2.5" />
                  {fmtWidgetClock(Math.ceil(getTimerLeft(t, now) / 1000))}
                </span>
              )}
            </div>
            <div className="text-notch-kpi font-bold leading-none tabular-nums">
              {fmtWidgetClock(rem / 1000)}
            </div>
            <BarTrack percent={pct} color={isWork ? "#ff6b4a" : "#30d158"} />
            <div className="mt-auto">
              <PillButton
                onClick={(e) => {
                  e.stopPropagation();
                  demoActions.togglePomo();
                }}
              >
                {p.running ? (
                  <Pause className="size-3 fill-current" />
                ) : (
                  <Play className="size-3 fill-current" />
                )}
                <span>{p.running ? "Pause" : "Start"}</span>
              </PillButton>
            </div>
          </Card>
        );
      }

      case "health":
        return (
          <Card
            key={`${id}-${slotIdx}`}
            onClick={() => onOpenTab("health")}
            className="flex flex-col justify-between"
          >
            <CardTitle icon={<HeartPulse className="size-3" />}>
              Health
            </CardTitle>
            <div className="text-notch-base font-semibold">
              💧 {data.health.today.water}/{data.health.goals.water} water
            </div>
            <div className="text-notch-xs text-notch-dim">
              🔥 {data.health.streak} day streak
            </div>
          </Card>
        );

      case "prayer":
        return (
          <Card
            key={`${id}-${slotIdx}`}
            onClick={() => onOpenTab("prayer")}
            className="flex flex-col justify-between"
          >
            <CardTitle icon={<Landmark className="size-3" />}>
              Prayer
            </CardTitle>
            <div className="text-notch-base font-bold text-notch-green">
              {data.prayer.place}
            </div>
            <div className="text-notch-caption text-notch-dim">
              {data.prayer.source}
            </div>
          </Card>
        );

      case "world":
        return (
          <Card
            key={`${id}-${slotIdx}`}
            onClick={() => onOpenTab("worldclock")}
            className="flex flex-col gap-1"
          >
            <CardTitle icon={<Globe className="size-3" />}>World</CardTitle>
            {settings.worldClocks.slice(0, 4).map((p) => (
              <div
                key={p.tz}
                className="flex items-center justify-between text-notch-xs"
              >
                <span className="truncate">{p.name}</span>
                <b className="tabular-nums">
                  {new Date(now).toLocaleTimeString([], {
                    timeZone: p.tz,
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: !settings.clock24h,
                  })}
                </b>
              </div>
            ))}
          </Card>
        );

      case "dayprogress": {
        const atHhMm = (hhmm: string) => {
          const [h, m] = (hhmm || "07:00").split(":").map(Number);
          const d = new Date(now);
          d.setHours(h || 0, m || 0, 0, 0);
          return d.getTime();
        };
        const wake = atHhMm(settings.wakeTime);
        let bed = atHhMm(settings.bedTime);
        if (bed <= wake) bed += 86_400_000;
        const frac = Math.max(0, Math.min(1, (now - wake) / (bed - wake)));
        const pct = Math.round(frac * 100);
        const leftMs = Math.max(0, bed - now);
        const leftH = Math.floor(leftMs / 3_600_000);
        const leftM = Math.floor((leftMs % 3_600_000) / 60_000);
        return (
          <Card
            key={`${id}-${slotIdx}`}
            onClick={() => onOpenTab("dayprogress")}
            className="flex flex-col justify-between gap-1"
          >
            <CardTitle>Day Progress</CardTitle>
            <div className="text-notch-kpi font-bold leading-none tabular-nums">
              {pct}%
            </div>
            <BarTrack percent={pct} />
            <div className="text-notch-2xs text-notch-dim truncate tabular-nums">
              {leftMs > 0 ? `${leftH}h ${leftM}m until bedtime` : "Past bedtime"}
            </div>
          </Card>
        );
      }

      case "screentime": {
        const st = data.screentime;
        const mins = Math.round(st.totalSecs / 60);
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        const topApp = st.apps[0];
        return (
          <Card
            key={`${id}-${slotIdx}`}
            onClick={() => onOpenTab("screentime")}
            className="flex flex-col justify-between gap-1"
          >
            <CardTitle icon={<Hourglass className="size-3" />}>
              Screen time
            </CardTitle>
            <div className="text-notch-kpi font-bold leading-none tabular-nums">
              {h > 0 ? `${h}h ${m}m` : `${m}m`}
            </div>
            <div className="text-notch-caption text-notch-dim truncate">
              {topApp ? `Most: ${topApp.name}` : "Today"}
            </div>
            <div className="mt-auto h-1.5 rounded-full bg-notch-fg/10 overflow-hidden flex">
              {st.categories.map((c) => (
                <div
                  key={c.name}
                  style={{
                    width: `${(c.secs / Math.max(1, st.totalSecs)) * 100}%`,
                    backgroundColor: c.color,
                  }}
                />
              ))}
            </div>
          </Card>
        );
      }

      case "quote": {
        const [q, a] =
          QUOTES[Math.floor(now / 86_400_000) % QUOTES.length];
        return (
          <Card
            key={`${id}-${slotIdx}`}
            className="flex flex-col justify-between"
          >
            <CardTitle icon={<Quote className="size-3" />}>Quote</CardTitle>
            <p className="text-notch-sm italic line-clamp-3">“{q}”</p>
            <span className="text-notch-2xs text-notch-dim">— {a}</span>
          </Card>
        );
      }
    }
  };

  return (
    <div className="h-full grid grid-cols-4 gap-2.5 pt-2.5">
      {settings.dashboardWidgets.slice(0, 4).map((w, i) => renderWidget(w, i))}
    </div>
  );
}
