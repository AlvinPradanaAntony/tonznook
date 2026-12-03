import { usePlayback } from "../music/Playback";
import { isNative } from "../../platform/windowBridge";
import { useState } from "react";
import { computeInkDark } from "../../design/looks";
import {
  demoActions,
  useDemoStore,
} from "../../demo/demoStore";
import { updateSettings, useSettings } from "../../settings/store";
import {
  Pause,
  Play,
  Quote,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  VolumeIcon,
} from "../../ui/icons";
import {
  BentoCard,
  BentoSlider,
  VinylRecord,
  WavyProgressBar,
  fmtSecs,
} from "./bentoShared";
import { SyncedLyricsPanel } from "../music/SyncedLyricsPanel";

export function BentoMediaView() {
  const settings = useSettings();
  const { data } = useDemoStore();
  const { track, active, playing, position: playhead, lyricPositionMs, controls, dispatch } = usePlayback();
  const showLyrics = settings.lyricsEnabled;
  const toggleLyrics = () => updateSettings({ lyricsEnabled: !showLyrics });
  const [showAppVol, setShowAppVol] = useState(false);

  const progressPct =
    track.duration > 0
      ? Math.min(100, (playhead / track.duration) * 100)
      : 0;

  const posMs = lyricPositionMs;

  const accentTintStyle =
    settings.colorGlow && active
      ? {
          background: `radial-gradient(130% 120% at 88% 118%, color-mix(in srgb, var(--accent) 34%, transparent) 0%, transparent 62%), radial-gradient(90% 100% at 0% 0%, color-mix(in srgb, var(--accent2) 20%, transparent) 0%, transparent 70%), var(--notch-card)`,
        }
      : undefined;

  const waveColor = settings.colorGlow ? "var(--accent)" : "var(--notch-blue)";
  const playInkDark =
    settings.colorGlow && active
      ? computeInkDark(track.accent)
      : false;

  return (
    <BentoCard
      className={`h-full flex items-center ${
        showLyrics ? "p-5 gap-10" : "p-3.5 gap-4"
      }`}
      style={accentTintStyle}
    >
      {/* Left Player Section */}
      <div
        className={`h-full flex ${
          showLyrics ? "w-[44%] flex-none flex-col justify-between" : "flex-1 items-center gap-5"
        }`}
      >
        {showLyrics ? (
          <>
            {/* Compact Header with Art + Metadata */}
            <div className="flex items-center gap-3.5 min-w-0">
              <VinylRecord
                artwork={track.artwork}
                alt={track.title}
                active={active}
                playing={playing}
                size={88}
                labelInset={19}
                disabled={!controls.toggle}
                onClick={() => dispatch({ action: "toggle" })}
              />
              <div className="min-w-0 flex-1">
                <div
                  className="text-notch-micro font-semibold uppercase tracking-[0.14em] truncate"
                  style={{ color: waveColor }}
                >
                  {active ? track.app : "MEDIA"}
                </div>
                <div className="bidi-plain text-notch-kpi font-bold leading-tight truncate mt-1">
                  {active ? track.title : "Nothing playing"}
                </div>
                <div className="bidi-plain text-notch-base text-notch-dim truncate mt-0.5">
                  {active
                    ? `${track.artist} · ${track.album}`
                    : "Play something in Spotify or Apple Music"}
                </div>
              </div>
            </div>

            {/* Wavy Progress + Timestamps */}
            <div className="flex flex-col gap-1">
              {showAppVol ? (
                <BentoSlider
                  icon={
                    <VolumeIcon
                      level={data.media.appVolume}
                      muted={data.media.appMuted}
                      className="size-3.5"
                    />
                  }
                  value={data.media.appVolume}
                  muted={data.media.appMuted}
                  accentColor={waveColor}
                  onIconClick={() => demoActions.toggleAppMute()}
                  iconTitle="App Volume (click to mute)"
                  onChange={(v) => demoActions.setAppVolume(v)}
                />
              ) : (
                <>
                  <WavyProgressBar
                    key={track.id}
                    progressPct={progressPct}
                    playing={playing}
                    accentColor={waveColor}
                    onPrepareSeek={() => dispatch({ action: "prepare" })}
                    onSeekFrac={controls.seek ? (frac) =>
                      dispatch({ action: "seek", millis: Math.round(frac * track.duration * 1000) }) : undefined}
                  />
                  <div className="flex justify-between text-notch-2xs text-notch-dim tabular-nums">
                    <span>{fmtSecs(playhead)}</span>
                    <span>{fmtSecs(track.duration)}</span>
                  </div>
                </>
              )}
            </div>

            {/* Playback Controls */}
            <MediaControlsRow
              variant="lyrics"
              playing={playing}
              shuffle={data.media.shuffle}
              repeat={data.media.repeat}
              showLyrics={showLyrics}
              showAppVol={showAppVol}
              appVolume={data.media.appVolume}
              appMuted={data.media.appMuted}
              accentColor={waveColor}
              playInkDark={playInkDark}
              onToggleLyrics={toggleLyrics}
              onToggleAppVol={() => { if (!isNative) setShowAppVol((v) => !v); }}
            />
          </>
        ) : (
          <>
            {/* Circular vinyl-record album art */}
            <VinylRecord
              artwork={track.artwork}
              alt={track.title}
              active={active}
              playing={playing}
              size={174}
              disabled={!controls.toggle}
              onClick={() => dispatch({ action: "toggle" })}
            />

            <div className="min-w-0 flex-1 h-[174px] flex flex-col justify-between py-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-notch-2xs font-bold uppercase tracking-[0.09em] opacity-75">
                    {active ? track.app : "MEDIA"}
                  </div>
                  <div className="bidi-plain text-notch-kpi font-bold leading-tight truncate mt-0.5">
                    {active ? track.title : "Nothing playing"}
                  </div>
                  <div className="bidi-plain text-notch-base text-notch-dim truncate mt-0.5">
                    {active
                      ? `${track.artist} · ${track.album}`
                      : "Play something in Spotify or Apple Music"}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                {showAppVol ? (
                  <BentoSlider
                    icon={
                      <VolumeIcon
                        level={data.media.appVolume}
                        muted={data.media.appMuted}
                        className="size-3.5"
                      />
                    }
                    value={data.media.appVolume}
                    muted={data.media.appMuted}
                    accentColor={waveColor}
                    onIconClick={() => demoActions.toggleAppMute()}
                    iconTitle="App Volume (click to mute)"
                    onChange={(v) => demoActions.setAppVolume(v)}
                  />
                ) : (
                  <>
                    <WavyProgressBar
                      key={track.id}
                      progressPct={progressPct}
                      playing={playing}
                      accentColor={waveColor}
                      onPrepareSeek={() => dispatch({ action: "prepare" })}
                      onSeekFrac={controls.seek ? (frac) =>
                      dispatch({ action: "seek", millis: Math.round(frac * track.duration * 1000) }) : undefined}
                    />
                    <div className="flex justify-between text-notch-caption text-notch-dim tabular-nums">
                      <span>{fmtSecs(playhead)}</span>
                      <span>{fmtSecs(track.duration)}</span>
                    </div>
                  </>
                )}
              </div>

              <MediaControlsRow
                playing={playing}
                shuffle={data.media.shuffle}
                repeat={data.media.repeat}
                showLyrics={showLyrics}
                showAppVol={showAppVol}
                appVolume={data.media.appVolume}
                appMuted={data.media.appMuted}
                accentColor={waveColor}
                playInkDark={playInkDark}
                onToggleLyrics={toggleLyrics}
                onToggleAppVol={() => { if (!isNative) setShowAppVol((v) => !v); }}
              />
            </div>
          </>
        )}
      </div>

      {/* Right: seamless synced lyrics (no divider, fades + blur at the edges) */}
      {showLyrics && (
        <SyncedLyricsPanel
          trackId={track.id}
          lines={track.lyrics}
          durationSec={track.duration}
          posMs={posMs}
          playing={playing}
          karaoke={settings.fxKaraoke}
        />
      )}
    </BentoCard>
  );
}

function MediaControlsRow({
  variant = "default",
  playing,
  shuffle,
  repeat,
  showLyrics,
  showAppVol,
  appVolume,
  appMuted,
  accentColor,
  playInkDark,
  onToggleLyrics,
  onToggleAppVol,
}: {
  variant?: "default" | "lyrics";
  playing: boolean;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  showLyrics: boolean;
  showAppVol: boolean;
  appVolume: number;
  appMuted: boolean;
  accentColor: string;
  playInkDark: boolean;
  onToggleLyrics: () => void;
  onToggleAppVol: () => void;
}) {
  const { controls, dispatch } = usePlayback();
  const roomy = variant === "lyrics";
  const sideBtn = (on: boolean) =>
    `size-7 rounded-full grid place-items-center transition-colors ${
      on
        ? "bg-notch-faint text-notch-text"
        : "text-notch-dim hover:bg-notch-faint hover:text-notch-text"
    }`;
  const modeBtn = (on: boolean) =>
    `${roomy ? "size-8" : "size-7"} rounded-full grid place-items-center transition-colors hover:bg-notch-faint ${
      on ? "text-notch-accent" : "text-notch-dim hover:text-notch-text"
    }`;
  const skipBtn = `${
    roomy ? "size-10" : "size-8"
  } rounded-full grid place-items-center hover:bg-notch-faint active:scale-90 transition`;
  const modeIcon = roomy ? "size-4" : "size-3.5";
  const skipIcon = roomy ? "size-5.5 fill-current" : "size-4 fill-current";

  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      <div className="flex justify-start">
        <button
          type="button"
          disabled={isNative}
          onClick={onToggleAppVol}
          title="App Volume"
          className={sideBtn(showAppVol)}
        >
          <VolumeIcon
            level={appVolume}
            muted={appMuted}
            className="size-3.5"
          />
        </button>
      </div>

      <div className={`flex items-center ${roomy ? "gap-2.5" : "gap-2"}`}>
        <button
          type="button"
          disabled={isNative}
          onClick={() => demoActions.toggleShuffle()}
          title="Shuffle"
          className={modeBtn(shuffle)}
        >
          <Shuffle className={modeIcon} />
        </button>
        <button
          type="button"
          disabled={!controls.previous}
          onClick={() => dispatch({ action: "previous" })}
          title="Previous"
          className={skipBtn}
        >
          <SkipBack className={skipIcon} />
        </button>
        <button
          type="button"
          disabled={!controls.toggle}
          onClick={() => dispatch({ action: "toggle" })}
          title="Play / Pause"
          className={`${
            roomy ? "size-16" : "size-10"
          } rounded-full grid place-items-center shadow-md hover:brightness-105 active:scale-90 transition ${
            playInkDark ? "text-black" : "text-white"
          }`}
          style={{
            backgroundColor: accentColor,
            boxShadow: roomy
              ? `0 0 0 6px color-mix(in srgb, ${accentColor} 22%, transparent), 0 6px 18px rgba(0,0,0,0.35)`
              : undefined,
          }}
        >
          {playing ? (
            <Pause className={`${roomy ? "size-5" : "size-4"} fill-current`} />
          ) : (
            <Play
              className={`${roomy ? "size-5" : "size-4"} fill-current ml-0.5`}
            />
          )}
        </button>
        <button
          type="button"
          disabled={!controls.next}
          onClick={() => dispatch({ action: "next" })}
          title="Next"
          className={skipBtn}
        >
          <SkipForward className={skipIcon} />
        </button>
        <button
          type="button"
          disabled={isNative}
          onClick={() => demoActions.cycleRepeat()}
          title={`Repeat: ${repeat}`}
          className={`relative ${modeBtn(repeat !== "off")}`}
        >
          <Repeat className={modeIcon} />
          {repeat === "one" && (
            <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-notch-accent text-black text-[7px] font-black grid place-items-center">
              1
            </span>
          )}
        </button>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onToggleLyrics}
          title="Toggle Lyrics"
          aria-pressed={showLyrics}
          className={`size-7 rounded-full grid place-items-center transition-colors ${
            showLyrics
              ? "bg-notch-faint text-notch-accent"
              : "text-notch-dim hover:bg-notch-faint hover:text-notch-text"
          }`}
        >
          <Quote className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
