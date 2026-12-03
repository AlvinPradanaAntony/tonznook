import type { CSSProperties } from "react";
import { getDemoPrayerDay, getDemoPrayerSkyPhase } from "../../demo/prayerSchedule";
import type { PrayerBackground } from "../../settings/store";

const SUN_POSITIONS = {
  morning: [433, 111],
  day: [559, 45],
  dusk: [609, 139],
} as const;

const SKY_PALETTE = {
  night: {
    top: "#080f25",
    mid: "#111e3d",
    horizon: "#253955",
    light: "#d7eaff",
    cloud: "#7183a3",
    glow: "#354e7e85",
    glowPos: "86% 20%",
  },
  dawn: {
    top: "#151832",
    mid: "#353154",
    horizon: "#6c485d",
    light: "#e2d7ff",
    cloud: "#f9b5ba",
    glow: "#ea9a8769",
    glowPos: "86% 155%",
  },
  morning: {
    top: "#76afdb",
    mid: "#b0d8ea",
    horizon: "#ffe2b4",
    light: "#fff2c7",
    cloud: "#fff8ee",
    glow: "#fff0c6ca",
    glowPos: "66% 74%",
  },
  day: {
    top: "#5caeea",
    mid: "#9bd8f9",
    horizon: "#d6effb",
    light: "#fff8dc",
    cloud: "#fff",
    glow: "#fff8dd8c",
    glowPos: "82% 17%",
  },
  duskLight: {
    top: "#9aafd5",
    mid: "#deb3bf",
    horizon: "#ffbf91",
    light: "#ffefbf",
    cloud: "#ffe1cd",
    glow: "#ffdf9cc2",
    glowPos: "91% 90%",
  },
  duskDark: {
    top: "#181930",
    mid: "#392b4b",
    horizon: "#664257",
    light: "#f1d4eb",
    cloud: "#bc7e9f",
    glow: "#dc756a62",
    glowPos: "91% 145%",
  },
} as const;

const CLOUD = "M0 34C0 26 8 20 17 21C20 10 30 5 40 9C48 0 65 2 72 16C83 13 94 20 94 28C104 28 110 32 110 37H0Z";
const STARS = [[351, 23], [407, 51], [455, 17], [505, 82], [540, 34], [589, 76], [632, 19], [654, 58]];

export function PrayerSky({ now, mode }: { now: number; mode: PrayerBackground }) {
  const today = getDemoPrayerDay(now);
  const phase = getDemoPrayerSkyPhase(now, today);
  const dark = phase === "night" || phase === "dawn";
  const twilight = phase === "dusk" && now >= today.maghrib;
  const sun = dark || twilight ? null : SUN_POSITIONS[phase];
  const tone = dark || twilight ? "dark" : "light";
  const palette = phase === "dusk" ? (tone === "dark" ? SKY_PALETTE.duskDark : SKY_PALETTE.duskLight) : SKY_PALETTE[phase];

  return (
    <div
      className="prayer-sky pointer-events-none absolute inset-0 hidden"
      data-tone={tone}
      style={
        {
          "--sky-light": palette.light,
          "--sky-cloud": palette.cloud,
          background: `radial-gradient(ellipse at ${palette.glowPos}, ${palette.glow}, transparent 64%), linear-gradient(170deg, ${palette.top}, ${palette.mid} 54%, ${palette.horizon})`,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <svg className="size-full" viewBox="0 0 680 196" preserveAspectRatio="xMaxYMid slice" focusable="false">
        {(dark || twilight) && (
          <g className={`fill-(--sky-light) ${phase === "dawn" || phase === "dusk" ? "opacity-35" : "opacity-72"}`}>
            {STARS.map(([x, y], index) => (
              <circle key={x} cx={x} cy={y} r={index % 3 === 0 ? 1.5 : 0.8} />
            ))}
          </g>
        )}
        {sun ? (
          <g transform={`translate(${sun[0]} ${sun[1]})`} className="fill-(--sky-light)">
            <circle r="42" opacity=".18" />
            <circle r="30" opacity=".24" />
            <circle r="17" opacity=".94" />
          </g>
        ) : dark && (
          <g transform={phase === "dawn" ? "translate(485 82)" : "translate(580 46)"} className="fill-(--sky-light)">
            <circle r="29" opacity=".1" />
            <path d="M9-17A18 18 0 1 0 17 8 17 17 0 0 1 9-17Z" opacity=".86" />
          </g>
        )}
        <g
          className={`fill-(--sky-cloud) ${tone === "dark" ? "opacity-15" : "opacity-32"} ${
            phase === "dusk" ? "translate-x-[18px] translate-y-[9px]" : ""
          } ${
            mode === "animated" ? "motion-safe:animate-[prayer-cloud-drift_44s_ease-in-out_infinite_alternate]" : ""
          }`}
        >
          <path d={CLOUD} transform="translate(363 91) scale(1.42 .65)" />
          <path d={CLOUD} transform="translate(586 68) scale(.76 .46)" />
        </g>
        <g
          className={`fill-(--sky-cloud) ${tone === "dark" ? "opacity-22" : "opacity-56"} ${
            phase === "dawn" ? "translate-x-[-18px] translate-y-[-8px]" : ""
          } ${
            mode === "animated" ? "motion-safe:animate-[prayer-cloud-drift_30s_ease-in-out_infinite_alternate-reverse]" : ""
          }`}
        >
          <path d={CLOUD} transform="translate(476 121) scale(1.8 .85)" />
          <path d={CLOUD} transform="translate(288 144) scale(1.2 .55)" />
        </g>
      </svg>
    </div>
  );
}
