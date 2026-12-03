import { useEffect, useState } from "react";
import { useDemoStore } from "../../demo/demoStore";
import {
  DEMO_PRAYER_TIME_ZONE,
  getDemoPrayerDay,
  getDemoPrayerSchedule,
  getDemoPrayerSkyPhase,
  PRAYER_KEYS,
} from "../../demo/prayerSchedule";
import { updateSettings, useSettings, type PrayerBackground } from "../../settings/store";
import { CloudSun, Hourglass, MapPin } from "../../ui/icons";

const DIRECTIONS = [
  "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
];

const POINTS = PRAYER_KEYS.map((key, index) => ({ key, position: 10 + index * 20 }));
// Both the SVG curve and its HTML markers use the same quadratic.
const ARC_END = POINTS[POINTS.length - 1].position;
const ARC_MIDDLE = ARC_END / 2;
const arcY = (position: number) => 8 + 23 * ((position - ARC_MIDDLE) / ARC_MIDDLE) ** 2;
const ARC = `M 0 ${arcY(0)} Q ${ARC_MIDDLE} ${16 - arcY(0)} ${ARC_END} ${arcY(ARC_END)}`;

function computeQibla(lat: number, lon: number): string {
  const radians = Math.PI / 180;
  const observer = lat * radians;
  const kaaba = 21.4225 * radians;
  const longitudeDelta = (39.8262 - lon) * radians;
  const angle = Math.atan2(
    Math.sin(longitudeDelta) * Math.cos(kaaba),
    Math.cos(observer) * Math.sin(kaaba) -
      Math.sin(observer) * Math.cos(kaaba) * Math.cos(longitudeDelta),
  );
  const degrees = (angle / radians + 360) % 360;
  return `${Math.round(degrees) % 360}° ${DIRECTIONS[Math.round(degrees / 22.5) % 16]}`;
}

function formatCountdown(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export default function PrayerView() {
  const settings = useSettings();
  const { data: { prayer } } = useDemoStore();
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const { day, tomorrow, next } = getDemoPrayerSchedule(now);
  const nextIndex = PRAYER_KEYS.indexOf(next);
  const previous = POINTS[nextIndex - 1];
  // Start the new arc at Isya so the marker keeps moving through midnight.
  const segmentStart = previous ? day[previous.key] : getDemoPrayerDay(day.fajr, -1).isha;
  const startPosition = previous?.position ?? 0;
  const progress = (now - segmentStart) / (day[next] - segmentStart);
  const currentPosition = startPosition + progress * (POINTS[nextIndex].position - startPosition);

  const formatTime = (timestamp: number) =>
    new Date(timestamp).toLocaleTimeString(settings.clock24h ? "en-GB" : "en-US", {
      timeZone: DEMO_PRAYER_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: !settings.clock24h,
    });

  const skyPhase = getDemoPrayerSkyPhase(now);
  const coolNowDot = skyPhase === "night" || skyPhase === "dawn";

  return (
    <section
      className="prayer-view @container grid h-full min-w-0 grid-cols-[minmax(170px,.83fr)_minmax(0,1.65fr)] content-safe-center items-center gap-x-5 gap-y-3 overflow-y-auto px-1 [--prayer-ink:var(--notch-text)] [--prayer-secondary:color-mix(in_srgb,var(--notch-text)_75%,transparent)] [--prayer-accent:var(--prayer-sky-accent,#93d9ff)] in-[.ink-dark]:[--prayer-accent:var(--prayer-sky-accent,#126386)] [--prayer-line:color-mix(in_srgb,var(--color-notch-fg)_30%,transparent)] [--prayer-chip:color-mix(in_srgb,var(--color-notch-fg)_8%,transparent)] text-(--prayer-ink) tabular-nums @max-[570px]:grid-cols-[minmax(104px,1fr)_minmax(0,2fr)] @max-[570px]:gap-x-2 @max-[570px]:gap-y-1.5 @max-[570px]:px-0 @max-[390px]:grid-cols-1 @max-[390px]:content-start @max-[390px]:gap-1"
      lang="id"
      aria-label="Waktu salat"
    >
      <div className="@max-[390px]:flex @max-[390px]:flex-wrap @max-[390px]:items-center @max-[390px]:gap-x-2 @max-[390px]:gap-y-0">
        <div className="grid">
          <span className="text-notch-micro text-(--prayer-secondary)">Salat berikutnya</span>
          <strong className="text-[16px] leading-[1.2] text-(--prayer-accent)">{prayer.names[next]}</strong>
        </div>
        <div className="mt-1 mb-1.5 flex items-center gap-3 @max-[570px]:flex-wrap @max-[570px]:gap-1 @max-[390px]:m-0">
          <span
            className="text-[30px] leading-[1.05] font-[650] tracking-tighter @max-[570px]:text-[25px]"
            role="timer"
            aria-label="Hitung mundur"
          >
            {formatCountdown(day[next] - now)}
          </span>
          <div className="grid">
            <time className="text-notch-base font-[650] whitespace-nowrap" dateTime={new Date(day[next]).toISOString()}>
              {formatTime(day[next])}
            </time>
            <span className="text-notch-micro text-(--prayer-secondary)">{tomorrow ? "Besok" : "Hari ini"}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-notch-2xs text-(--prayer-secondary)">
          <MapPin size={13} className="shrink-0 text-(--prayer-accent)" aria-hidden="true" />
          <span>
            <strong className="font-semibold text-(--prayer-ink)">{prayer.place}</strong> · Jadwal demo WIB
          </span>
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-0 text-notch-2xs text-(--prayer-secondary) @max-[570px]:gap-x-1.5 @max-[570px]:text-notch-micro [&_b]:font-semibold [&_b]:text-(--prayer-ink) [&_span]:whitespace-nowrap">
          <span>Imsak <b>{formatTime(day.imsak)}</b></span>
          <span>Terbit <b>{formatTime(day.sunrise)}</b></span>
          <span>Kiblat <b>{computeQibla(settings.prayerLocation.lat, settings.prayerLocation.lon)}</b></span>
        </div>
        <div className="relative mt-1 h-[40px]" role="img" aria-label={`Waktu sekarang ${formatTime(now)} WIB`}>
          <svg className="block size-full overflow-visible" viewBox="0 0 100 40" preserveAspectRatio="none" focusable="false">
            <path
              className="fill-none stroke-(--prayer-line) stroke-2 [stroke-linecap:round]"
              strokeDasharray="0.1 5"
              vectorEffect="non-scaling-stroke"
              d={ARC}
            />
          </svg>
          {POINTS.map(({ key, position }) => {
            const isNext = key === next;
            const isPast = day[key] <= now;
            return (
              <span
                key={key}
                className={`absolute -translate-1/2 rounded-full ${
                  isNext
                    ? 'size-4 border-notch-active border-(--prayer-accent) bg-(--prayer-chip) shadow-[0_0_9px_color-mix(in_srgb,var(--prayer-accent)_32%,transparent)] before:absolute before:inset-1 before:rounded-[inherit] before:bg-(--prayer-accent) before:content-[""]'
                    : isPast
                      ? "size-2 bg-(--prayer-line)"
                      : "size-2 bg-[color-mix(in_srgb,var(--prayer-ink)_56%,transparent)]"
                }`}
                style={{ left: `${position}%`, top: arcY(position) }}
              />
            );
          })}
          <span
            className={`absolute size-3 -translate-1/2 rounded-full border-2 ${
              coolNowDot
                ? "border-[#25203a] bg-[#ddd1ff] shadow-[0_0_0_1px_#ddd1ff]"
                : "border-[#252016] bg-[#ffd279] shadow-[0_0_0_1px_#ffd279]"
            }`}
            title={`Sekarang ${formatTime(now)} WIB`}
            style={{ left: `${currentPosition}%`, top: arcY(currentPosition) }}
          />
        </div>
        <ol
          className="m-0 grid list-none grid-cols-5 p-0 text-center"
          aria-label={tomorrow ? "Jadwal besok" : "Jadwal hari ini"}
        >
          {POINTS.map(({ key }) => {
            const isNext = key === next;
            const isPast = day[key] <= now;
            return (
              <li
                key={key}
                className={`grid text-notch-2xs leading-[1.3] @max-[570px]:text-notch-micro ${
                  isNext ? "font-[650] text-(--prayer-accent)" : "text-(--prayer-secondary)"
                }`}
                aria-current={isNext ? "true" : undefined}
              >
                <span>{prayer.names[key]}</span>
                <time
                  className={`text-notch-xs font-[650] @max-[570px]:text-notch-micro ${
                    isNext ? "text-(--prayer-accent)" : isPast ? "text-(--prayer-secondary)" : "text-(--prayer-ink)"
                  }`}
                  dateTime={new Date(day[key]).toISOString()}
                >
                  {formatTime(day[key])}
                </time>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="col-span-full flex justify-between gap-2 @max-[390px]:flex-wrap">
        <label className="inline-flex min-h-8 items-center gap-1.5 rounded-notch-input border border-[color-mix(in_srgb,var(--prayer-line)_45%,transparent)] bg-(--prayer-chip) px-2 pr-1.5 text-notch-2xs text-(--prayer-secondary) [&_option]:bg-[Canvas] [&_option]:text-[CanvasText]">
          <CloudSun size={14} className="shrink-0" aria-hidden="true" />
          <span>Latar</span>
          <select
            className="cursor-pointer rounded-notch-micro bg-transparent p-0.5 font-[650] text-(--prayer-ink) [color-scheme:var(--prayer-scheme,dark)] focus-visible:outline-2 focus-visible:outline-(--prayer-accent)"
            aria-label="Latar langit"
            value={settings.prayerBackground}
            onChange={(event) => updateSettings({ prayerBackground: event.target.value as PrayerBackground })}
          >
            <option value="animated">Animasi</option>
            <option value="static">Statis</option>
            <option value="off">Mati</option>
          </select>
        </label>
        <label className="inline-flex min-h-8 items-center gap-1.5 rounded-notch-input border border-[color-mix(in_srgb,var(--prayer-line)_45%,transparent)] bg-(--prayer-chip) px-2 pr-1.5 text-notch-2xs text-(--prayer-secondary) [&_option]:bg-[Canvas] [&_option]:text-[CanvasText]">
          <Hourglass size={13} className="shrink-0" aria-hidden="true" />
          <span>Hitung mundur di notch tertutup</span>
          <select
            className="cursor-pointer rounded-notch-micro bg-transparent p-0.5 font-[650] text-(--prayer-ink) [color-scheme:var(--prayer-scheme,dark)] focus-visible:outline-2 focus-visible:outline-(--prayer-accent)"
            aria-label="Hitung mundur di notch tertutup"
            value={settings.prayerBefore}
            onChange={(event) => updateSettings({ prayerBefore: Number(event.target.value) })}
          >
            <option value={0}>Mati</option>
            {[5, 10, 15, 30].map((minutes) => (
              <option key={minutes} value={minutes}>{minutes} menit</option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}
