import { useEffect, useState } from "react";
import { playCompletionChime } from "../../audio/focusSound";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import {
  Droplet,
  Eye,
  Flame,
  HeartPulse,
  Minus,
  Play,
  Plus,
  X,
} from "../../ui/icons";
import { BarTrack, PillButton, RoundButton } from "../../ui/primitives";

const BREATH_PHASES: ReadonlyArray<readonly [string, number, number]> = [
  ["Breathe in", 4, 1.85],
  ["Hold", 4, 1.85],
  ["Breathe out", 6, 1.0],
  ["Hold", 2, 1.0],
];

const STRETCHES: ReadonlyArray<readonly [string, string]> = [
  ["Neck rolls", "Slowly roll your head in a circle, 5 times each way."],
  [
    "Shoulder shrugs",
    "Lift your shoulders to your ears, hold 2 seconds, release. Repeat 10×.",
  ],
  [
    "Chest opener",
    "Clasp hands behind your back, straighten arms and lift gently.",
  ],
  [
    "Seated twist",
    "Sit tall, turn your upper body to the right, hold 15s. Then left.",
  ],
  [
    "Wrist stretch",
    "Arm forward, palm up, gently pull fingers back. Switch hands.",
  ],
  ["Stand & walk", "Stand up, walk around and get a glass of water."],
];

export default function HealthView(_props: ModuleViewProps) {
  const { data } = useDemoStore();
  const h = data.health;

  const [now, setNow] = useState(() => Date.now());
  const [guideMode, setGuideMode] = useState<
    "none" | "breath" | "stretch" | "eye"
  >("none");
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [stretchIdx, setStretchIdx] = useState(0);
  const [secsLeft, setSecsLeft] = useState(60);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (guideMode === "none") return;

    const ringChime = () => {
      if (!data.dnd) playCompletionChime();
    };

    if (guideMode === "eye") {
      setSecsLeft(20);
      const id = window.setInterval(() => {
        setSecsLeft((s) => {
          if (s <= 1) {
            setGuideMode("none");
            demoActions.logBreak();
            ringChime();
            return 0;
          }
          return s - 1;
        });
      }, 1000);
      return () => window.clearInterval(id);
    }

    if (guideMode === "stretch") {
      setStretchIdx(0);
      setSecsLeft(STRETCHES.length * 20);
      const id = window.setInterval(() => {
        setSecsLeft((s) => {
          if (s <= 1) {
            setGuideMode("none");
            demoActions.logBreak();
            ringChime();
            return 0;
          }
          const nextElapsed = STRETCHES.length * 20 - (s - 1);
          setStretchIdx(
            Math.min(STRETCHES.length - 1, Math.floor(nextElapsed / 20)),
          );
          return s - 1;
        });
      }, 1000);
      return () => window.clearInterval(id);
    }

    // Guided 4-4-6-2 breathing for 60s
    setSecsLeft(60);
    setPhaseIdx(0);
    let phaseElapsed = 0;
    let curPhase = 0;
    const id = window.setInterval(() => {
      phaseElapsed += 1;
      const dur = BREATH_PHASES[curPhase % BREATH_PHASES.length][1];
      if (phaseElapsed >= dur) {
        phaseElapsed = 0;
        curPhase++;
        setPhaseIdx(curPhase % BREATH_PHASES.length);
      }
      setSecsLeft((s) => {
        if (s <= 1) {
          setGuideMode("none");
          demoActions.logMindful(1);
          ringChime();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [data.dnd, guideMode]);

  const rings: Array<{ key: "breaks" | "water" | "mindful"; color: string }> = [
    { key: "breaks", color: "#30d158" },
    { key: "water", color: "#64d2ff" },
    { key: "mindful", color: "#bf5af2" },
  ];

  const minsSinceBreak = Math.max(
    1,
    Math.round((now - h.lastBreakAt) / 60_000),
  );
  const sinceLabel =
    minsSinceBreak < 60
      ? `${minsSinceBreak}m`
      : `${Math.floor(minsSinceBreak / 60)}h ${minsSinceBreak % 60}m`;

  const [breathLabel, breathDur, breathScale] = BREATH_PHASES[phaseIdx];
  const [stretchTitle, stretchDesc] = STRETCHES[stretchIdx];

  return (
    <div className="h-full flex gap-3.5 pt-2">
      {/* Concentric Rings */}
      <div className="w-[144px] flex-none flex flex-col items-center justify-center gap-2">
        <svg viewBox="0 0 128 128" className="size-[122px] -rotate-90">
          {rings.map(({ key, color }, idx) => {
            const r = 54 - idx * 14;
            const c = 2 * Math.PI * r;
            const frac = Math.min(1, h.today[key] / Math.max(1, h.goals[key]));
            return (
              <g key={key}>
                <circle
                  cx="64"
                  cy="64"
                  r={r}
                  fill="none"
                  stroke={`${color}33`}
                  strokeWidth="9"
                />
                <circle
                  cx="64"
                  cy="64"
                  r={r}
                  fill="none"
                  stroke={color}
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={c}
                  strokeDashoffset={c * (1 - frac)}
                  className="transition-[stroke-dashoffset] duration-500"
                />
              </g>
            );
          })}
        </svg>
        <div className="flex items-center gap-2.5 text-notch-caption font-semibold tabular-nums">
          <span className="text-notch-green">
            {h.today.breaks}/{h.goals.breaks}
          </span>
          <span className="text-notch-cyan">
            {h.today.water}/{h.goals.water}
          </span>
          <span className="text-notch-purple">
            {h.today.mindful}/{h.goals.mindful}
          </span>
        </div>
      </div>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        <div className="flex items-center justify-between text-notch-sm text-notch-dim">
          <span>
            Last break{" "}
            <b className="text-notch-text">{sinceLabel}</b> ago
          </span>
          <span className="inline-flex items-center gap-1">
            <Flame className="size-3.5 text-notch-orange" />
            <b className="text-notch-text">{h.streak}</b> day streak
          </span>
        </div>

        {guideMode !== "none" ? (
          <div className="flex-1 rounded-notch-card bg-notch-card px-4 py-3 flex items-center gap-4">
            <div className="size-[100px] flex-none grid place-items-center">
              {guideMode === "breath" ? (
                <div
                  className="size-12 rounded-full transition-transform ease-in-out"
                  style={{
                    background:
                      "radial-gradient(circle at 35% 35%, #8be9ff, #0a84ff 60%, #5e5ce6)",
                    boxShadow: "0 0 28px rgba(10,132,255,0.6)",
                    transform: `scale(${breathScale})`,
                    transitionDuration: `${breathDur}s`,
                  }}
                />
              ) : guideMode === "stretch" ? (
                <HeartPulse className="size-12 text-notch-green" />
              ) : (
                <Eye className="size-12 text-notch-yellow" />
              )}
            </div>
            <div className="flex-1 min-w-0 flex flex-col gap-1.5">
              <b className="text-notch-lg truncate">
                {guideMode === "breath"
                  ? breathLabel
                  : guideMode === "stretch"
                    ? `${stretchIdx + 1}. ${stretchTitle}`
                    : "Look 20 ft away"}
              </b>
              <span className="text-notch-sm text-notch-dim tabular-nums leading-snug">
                {guideMode === "stretch"
                  ? `${stretchDesc} (${secsLeft}s left)`
                  : `${secsLeft}s remaining`}
              </span>
              <BarTrack
                percent={
                  guideMode === "breath"
                    ? ((60 - secsLeft) / 60) * 100
                    : guideMode === "stretch"
                      ? ((stretchIdx + 1) / STRETCHES.length) * 100
                      : ((20 - secsLeft) / 20) * 100
                }
              />
              <div className="pt-1">
                <PillButton onClick={() => setGuideMode("none")}>
                  <X className="size-3" /> End
                </PillButton>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 grid grid-cols-2 gap-2">
            <div className="rounded-notch-card bg-notch-card p-2.5 flex flex-col justify-between">
              <div className="flex items-center gap-2 text-notch-base font-semibold">
                <span className="size-5 rounded-notch-control bg-notch-cyan/15 text-notch-cyan grid place-items-center">
                  <Droplet className="size-3" />
                </span>
                Water
              </div>
              <div className="flex items-center justify-between">
                <RoundButton
                  size="sm"
                  onClick={() => demoActions.addWater(-1)}
                >
                  <Minus className="size-3" />
                </RoundButton>
                <span className="text-notch-lg font-bold tabular-nums">
                  {h.today.water}
                  <span className="text-notch-xs font-normal text-notch-dim">
                    {" "}
                    / {h.goals.water}
                  </span>
                </span>
                <RoundButton
                  size="sm"
                  onClick={() => demoActions.addWater(1)}
                >
                  <Plus className="size-3" />
                </RoundButton>
              </div>
            </div>

            <div className="rounded-notch-card bg-notch-card p-2.5 flex flex-col justify-between">
              <div className="flex items-center gap-2 text-notch-base font-semibold">
                <span className="size-5 rounded-notch-control bg-notch-green/15 text-notch-green grid place-items-center">
                  <HeartPulse className="size-3" />
                </span>
                Movement break
              </div>
              <div className="text-notch-caption text-notch-dim">
                6 desk stretches · 2 min
              </div>
              <PillButton onClick={() => setGuideMode("stretch")}>
                <Play className="size-3" /> Start
              </PillButton>
            </div>

            <div className="rounded-notch-card bg-notch-card p-2.5 flex flex-col justify-between">
              <div className="flex items-center gap-2 text-notch-base font-semibold">
                <span className="size-5 rounded-notch-control bg-notch-purple/15 text-notch-purple grid place-items-center">
                  <HeartPulse className="size-3" />
                </span>
                Breathing
              </div>
              <div className="text-notch-caption text-notch-dim">
                Calm 4-4-6 cadence · 1 min
              </div>
              <PillButton onClick={() => setGuideMode("breath")}>
                <Play className="size-3" /> Start
              </PillButton>
            </div>

            <div className="rounded-notch-card bg-notch-card p-2.5 flex flex-col justify-between">
              <div className="flex items-center gap-2 text-notch-base font-semibold">
                <span className="size-5 rounded-notch-control bg-notch-yellow/15 text-notch-yellow grid place-items-center">
                  <Eye className="size-3" />
                </span>
                Eye break
              </div>
              <div className="text-notch-caption text-notch-dim">
                20-20-20 rule · 20s rest
              </div>
              <PillButton onClick={() => setGuideMode("eye")}>
                <Play className="size-3" /> Now
              </PillButton>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
