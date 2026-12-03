import { usePlayback } from "../music/Playback";
import { isNative } from "../../platform/windowBridge";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  demoActions,
  useDemoStore,
} from "../../demo/demoStore";
import { dayAt } from "../../demo/fixtures";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { SyncedLyricsPanel } from "../music/SyncedLyricsPanel";
import { updateSettings, useSettings } from "../../settings/store";
import {
  Music,
  Pause,
  Play,
  Plus,
  Quote,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Video,
  VolumeIcon,
} from "../../ui/icons";

function fmtSecs(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function pointerPosition(event: PointerEvent<HTMLDivElement>, duration: number) {
  const { left, width } = event.currentTarget.getBoundingClientRect();
  if (width <= 0) return 0;
  return Math.max(0, Math.min(1, (event.clientX - left) / width)) * duration;
}

const SCRUB_HOLD = "classic-music-scrub";

export default function HomeView({ onOpenTab, holdOpen, releaseHold }: ModuleViewProps) {
  const settings = useSettings();
  const { data } = useDemoStore();
  const { track, active, playing, position: playhead, lyricPositionMs, controls, dispatch } = usePlayback();

  const showLyrics = settings.lyricsEnabled;
  const [showAppVol, setShowAppVol] = useState(false);
  const [scrub, setScrub] = useState<{ trackId: string; position: number } | null>(null);
  const scrubPointer = useRef<number | null>(null);
  const [mirrorLive, setMirrorLive] = useState(false);
  const [mirrorError, setMirrorError] = useState<string | null>(null);
  const [selDayOffset, setSelDayOffset] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => () => releaseHold(SCRUB_HOLD), [releaseHold]);

  const endScrub = () => {
    scrubPointer.current = null;
    setScrub(null);
    releaseHold(SCRUB_HOLD);
  };

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  const toggleMirror = async () => {
    if (mirrorLive) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setMirrorLive(false);
      setMirrorError(null);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMirrorLive(true);
      setMirrorError("Demo camera");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = stream;
      setMirrorLive(true);
      setMirrorError(null);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 0);
    } catch {
      setMirrorLive(true);
      setMirrorError("Demo preview");
    }
  };

  const isScrubbing = scrub !== null && scrub.trackId === track.id;
  const position = isScrubbing ? scrub.position : playhead;
  const progressPct =
    track.duration > 0
      ? Math.min(100, (position / track.duration) * 100)
      : 0;

  const posMs = isScrubbing ? position * 1000 : lyricPositionMs;

  // 7-day calendar strip centered around today (-1..+5)
  const stripDays = Array.from({ length: 7 }, (_, i) => {
    const offset = i - 1;
    const d = new Date(dayAt(12, 0, offset));
    const dayStart = dayAt(0, 0, offset);
    const dayEnd = dayAt(23, 59, offset);
    const hasEvent = data.events.some(
      (ev) => ev.end >= dayStart && ev.start <= dayEnd,
    );
    return {
      offset,
      wd: d.toLocaleDateString([], { weekday: "short" }).slice(0, 2),
      num: d.getDate(),
      isToday: offset === 0,
      hasEvent,
    };
  });

  const selStart = dayAt(0, 0, selDayOffset);
  const selEnd = dayAt(23, 59, selDayOffset);
  const dayEvents = data.events.filter(
    (ev) => ev.end >= selStart && ev.start <= selEnd,
  );

  return (
    <div className="h-full flex items-stretch gap-3.5 pt-2.5">
      {/* Music Player */}
      <div className="music-container flex-1 min-w-0 flex items-center">
        <div className="flex-1 min-w-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 items-center">
          {/* Album Art */}
          <div className="music-art-wrap relative size-[60px] flex-none">
            {active ? (
              <>
                {settings.colorGlow && (
                  <img
                    src={track.artwork}
                    alt=""
                    className="absolute inset-0 size-full object-cover rounded-notch-panel blur-[18px] saturate-150 opacity-75 scale-105 pointer-events-none"
                  />
                )}
                <button
                  type="button"
                  aria-label="Play / Pause"
                  disabled={!controls.toggle}
                  onClick={() => dispatch({ action: "toggle" })}
                  className={"relative z-10 size-full rounded-notch-panel overflow-hidden shadow-[0_4px_18px_rgba(0,0,0,0.45)] transition-transform duration-300 " +
                    (playing ? "scale-100" : "scale-90 brightness-75")}
                >
                  <img src={track.artwork} alt="" className="size-full object-cover" />
                </button>
              </>
            ) : (
              <div className="size-full rounded-notch-panel bg-linear-to-br from-zinc-700 to-zinc-900 grid place-items-center text-zinc-400">
                <Music className="size-5" />
              </div>
            )}
            <span className="absolute -right-1 -bottom-1 z-20 px-1 h-4 rounded-notch-micro bg-[#1c1c1e] text-white border border-notch-ring text-notch-micro font-bold grid place-items-center">
              {track.app.slice(0, 1)}
            </span>
          </div>

          {/* Title & Artist + Lyrics Toggle */}
          <div className="min-w-0 flex items-start gap-1">
            <div className="min-w-0 flex-1">
              <div className="bidi-plain text-notch-lg font-semibold text-notch-text truncate">
                {active ? track.title : "Nothing playing"}
              </div>
              <div className="bidi-plain text-notch-base text-notch-dim truncate">
                {active
                  ? `${track.artist} · ${track.album}`
                  : "Play something in Spotify or Apple Music…"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => updateSettings({ lyricsEnabled: !showLyrics })}
              title="Synced Lyrics"
              aria-pressed={showLyrics}
              className={`size-8 rounded-full grid place-items-center flex-none transition-colors ${
                showLyrics
                  ? "bg-notch-faint text-notch-accent"
                  : "text-notch-dim hover:bg-notch-faint hover:text-notch-text"
              }`}
            >
              <Quote className="size-3" />
            </button>
          </div>

          {/* Seek Bar or App Volume Swap */}
          <div className="col-span-2">
            {showAppVol ? (
              <div className="flex items-center gap-2 h-5">
                <button
                  type="button"
                  disabled={isNative}
                  onClick={() => demoActions.toggleAppMute()}
                  className="size-5 rounded-full grid place-items-center hover:bg-notch-faint"
                >
                  <VolumeIcon
                    level={data.media.appVolume}
                    muted={data.media.appMuted}
                    className="size-3.5"
                  />
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={data.media.appMuted ? 0 : data.media.appVolume}
                  onChange={(e) =>
                    demoActions.setAppVolume(Number(e.target.value))
                  }
                  className="flex-1 h-1.5 accent-notch-accent cursor-pointer"
                />
                <span className="text-notch-caption text-notch-dim tabular-nums w-8 text-right">
                  {data.media.appMuted ? "Mute" : `${data.media.appVolume}%`}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 h-5">
                <span className="text-notch-caption text-notch-dim tabular-nums w-8">
                  {fmtSecs(position)}
                </span>
                <div
                  role="slider"
                  aria-label="Playback position"
                  aria-valuemin={0}
                  aria-valuemax={track.duration}
                  aria-valuenow={position}
                  aria-valuetext={`${fmtSecs(position)} / ${fmtSecs(track.duration)}`}
                  aria-disabled={!controls.seek}
                  tabIndex={controls.seek ? 0 : -1}
                  onPointerDown={(e) => {
                    if (!controls.seek) return;
                    if (!e.isPrimary || e.button !== 0 || scrubPointer.current !== null) return;
                    dispatch({ action: "prepare" });
                    e.currentTarget.setPointerCapture(e.pointerId);
                    scrubPointer.current = e.pointerId;
                    holdOpen(SCRUB_HOLD);
                    setScrub({
                      trackId: track.id,
                      position: pointerPosition(e, track.duration),
                    });
                  }}
                  onPointerMove={(e) => {
                    if (scrubPointer.current !== e.pointerId || !isScrubbing) return;
                    setScrub({
                      trackId: track.id,
                      position: pointerPosition(e, track.duration),
                    });
                  }}
                  onPointerUp={(e) => {
                    if (scrubPointer.current !== e.pointerId) return;
                    if (isScrubbing) dispatch({ action: "seek", millis: Math.round(pointerPosition(e, track.duration) * 1000) });
                    endScrub();
                  }}
                  onLostPointerCapture={(e) => {
                    if (scrubPointer.current === e.pointerId) endScrub();
                  }}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (!controls.seek) return;
                    let target: number;
                    switch (e.key) {
                      case "ArrowLeft":
                      case "ArrowDown":
                        target = position - 5;
                        break;
                      case "ArrowRight":
                      case "ArrowUp":
                        target = position + 5;
                        break;
                      case "Home":
                        target = 0;
                        break;
                      case "End":
                        target = track.duration;
                        break;
                      default:
                        return;
                    }
                    e.preventDefault();
                    e.stopPropagation();
                    dispatch({ action: "seek", millis: Math.round(target * 1000) });
                  }}
                  data-scrubbing={isScrubbing}
                  className="group relative flex-1 min-w-0 h-full touch-none cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-notch-accent"
                >
                  <div
                    className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 group-hover:h-[7px] group-data-[scrubbing=true]:h-[7px] rounded-full bg-notch-fg/15 transition-[height]"
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${progressPct}%`,
                        backgroundColor: settings.colorGlow
                          ? "var(--accent)"
                          : "var(--notch-text)",
                      }}
                    />
                    <div
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 size-2.5 rounded-full bg-white shadow scale-0 group-hover:scale-100 group-focus-visible:scale-100 group-data-[scrubbing=true]:scale-100"
                      style={{ left: `${progressPct}%` }}
                    />
                  </div>
                </div>
                <span className="text-notch-caption text-notch-dim tabular-nums w-8 text-right">
                  -{fmtSecs(Math.max(0, track.duration - position))}
                </span>
              </div>
            )}
          </div>

          {/* Playback Controls */}
          <div className="col-span-2 flex items-center justify-center gap-1.5">
            <div className="flex-1" />
            <button
              type="button"
              disabled={isNative}
              onClick={() => demoActions.toggleShuffle()}
              title="Shuffle"
              className={`music-ctl-small size-7 rounded-full grid place-items-center hover:bg-notch-faint ${
                data.media.shuffle
                  ? "text-notch-accent"
                  : "text-notch-dim"
              }`}
            >
              <Shuffle className="size-3.5" />
            </button>
            <button
              type="button"
              disabled={!controls.previous}
              onClick={() => dispatch({ action: "previous" })}
              title="Previous"
              className="size-8 rounded-full grid place-items-center hover:bg-notch-faint active:scale-90 transition"
            >
              <SkipBack className="size-4 fill-current" />
            </button>
            <button
              type="button"
              disabled={!controls.toggle}
              onClick={() => dispatch({ action: "toggle" })}
              title="Play / Pause"
              className="size-10 rounded-full grid place-items-center hover:bg-notch-faint active:scale-90 transition"
            >
              {playing ? (
                <Pause className="size-5 fill-current" />
              ) : (
                <Play className="size-5 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              disabled={!controls.next}
              onClick={() => dispatch({ action: "next" })}
              title="Next"
              className="size-8 rounded-full grid place-items-center hover:bg-notch-faint active:scale-90 transition"
            >
              <SkipForward className="size-4 fill-current" />
            </button>
            <button
              type="button"
              disabled={isNative}
              onClick={() => demoActions.cycleRepeat()}
              title={`Repeat: ${data.media.repeat}`}
              className={`music-ctl-small relative size-7 rounded-full grid place-items-center hover:bg-notch-faint ${
                data.media.repeat !== "off"
                  ? "text-notch-accent"
                  : "text-notch-dim"
              }`}
            >
              <Repeat className="size-3.5" />
              {data.media.repeat === "one" && (
                <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-notch-accent text-black text-[7px] font-black grid place-items-center">
                  1
                </span>
              )}
            </button>
            <div className="flex-1 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  endScrub();
                  setShowAppVol((v) => !v);
                }}
                title="App Volume"
                className={`size-8 rounded-full grid place-items-center ${
                  showAppVol
                    ? "bg-notch-faint text-notch-text"
                    : "text-notch-dim hover:bg-notch-faint"
                }`}
              >
                <VolumeIcon
                  level={data.media.appVolume}
                  muted={data.media.appMuted}
                  className="size-3"
                />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Side: Either Lyrics Panel OR Calendar + Mirror */}
      {showLyrics ? (
        <SyncedLyricsPanel
          className="flex-[1.15]"
          trackId={track.id}
          lines={track.lyrics}
          durationSec={track.duration}
          posMs={posMs}
          playing={playing && !isScrubbing}
          karaoke={settings.fxKaraoke}
        />
      ) : (
        <>
          {/* Mini Calendar Strip */}
          <div className="w-[196px] flex-none border-l border-notch-fg/8 pl-3.5 flex flex-col min-h-0">
            <div className="flex items-center justify-between text-notch-base font-semibold">
              <span>
                {new Date().toLocaleDateString([], { month: "long" })}{" "}
                <em className="not-italic text-notch-dim font-medium">
                  {new Date().getFullYear()}
                </em>
              </span>
              <button
                type="button"
                onClick={() => onOpenTab("calendar")}
                title="Open Calendar"
                className="size-5 rounded-notch-control grid place-items-center text-notch-dim hover:bg-notch-faint hover:text-notch-text"
              >
                <Plus className="size-3" />
              </button>
            </div>

            <div className="flex justify-between my-1.5">
              {stripDays.map((d) => {
                const selected = d.offset === selDayOffset;
                return (
                  <button
                    key={d.offset}
                    type="button"
                    onClick={() => setSelDayOffset(d.offset)}
                    className={`relative w-6 py-0.5 rounded-notch-input flex flex-col items-center leading-tight ${
                      selected
                        ? d.isToday
                          ? "bg-notch-red text-white"
                          : "bg-notch-fg/15"
                        : "hover:bg-notch-faint"
                    }`}
                  >
                    <small
                      className={`text-notch-micro uppercase font-semibold ${
                        selected && d.isToday
                          ? "text-white"
                          : "text-notch-dim"
                      }`}
                    >
                      {d.wd}
                    </small>
                    <b
                      className={`text-notch-sm font-semibold ${
                        !selected && d.isToday ? "text-notch-red" : ""
                      }`}
                    >
                      {d.num}
                    </b>
                    {d.hasEvent && !selected && (
                      <span className="size-1 rounded-full bg-notch-dim mt-0.5" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar flex flex-col gap-1">
              {dayEvents.length === 0 ? (
                <div className="text-notch-xs text-notch-dim py-1">
                  Nothing scheduled
                </div>
              ) : (
                dayEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onOpenTab("calendar")}
                    className="flex gap-2 px-1.5 py-1 rounded-notch-input hover:bg-notch-faint text-left"
                  >
                    <span
                      className="w-1 rounded-full flex-none"
                      style={{ backgroundColor: ev.color }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="bidi-plain block text-notch-sm font-semibold truncate">
                        {ev.title}
                      </span>
                      <span className="block text-notch-2xs text-notch-dim tabular-nums">
                        {new Date(ev.start).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {ev.location ? ` · ${ev.location}` : ""}
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Compact Mirror Tile */}
          {settings.mirrorEnabled && (
            <button
              type="button"
              onClick={() => void toggleMirror()}
              title={mirrorLive ? "Stop mirror" : "Toggle webcam mirror"}
              className={`size-[100px] flex-none self-center relative overflow-hidden bg-notch-faint hover:bg-notch-fg/10 transition-all ${
                settings.mirrorShape === "circle"
                  ? "rounded-full"
                  : "rounded-notch-bento"
              }`}
            >
              {mirrorLive && !mirrorError ? (
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="size-full object-cover -scale-x-100"
                />
              ) : mirrorLive && mirrorError ? (
                <div className="size-full bg-linear-to-br from-[#1f2937] via-[#312e81] to-[#0f172a] flex flex-col items-center justify-center gap-1 text-white/90">
                  <Video className="size-5 text-notch-cyan" />
                  <span className="text-notch-2xs font-semibold">
                    {mirrorError}
                  </span>
                </div>
              ) : (
                <div className="size-full flex flex-col items-center justify-center gap-1.5 text-notch-dim">
                  <Video className="size-5" />
                  <span className="text-notch-xs font-semibold">Mirror</span>
                </div>
              )}
            </button>
          )}
        </>
      )}
    </div>
  );
}
