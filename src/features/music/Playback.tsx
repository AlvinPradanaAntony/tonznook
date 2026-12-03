import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { demoActions, getCurrentTrack, useDemoStore } from "../../demo/demoStore";
import type { DemoTrack } from "../../demo/fixtures";
import { mediaBridge, type NativePlayback, type PlaybackAction, type PlaybackCapabilities, type PlaybackUpdate, type Recording } from "../../platform/mediaBridge";
import { isNative } from "../../platform/windowBridge";
import { useSettings } from "../../settings/store";
import { LYRIC_SOURCES, stepLyricClock, type LyricDocument, type LyricLine, type LyricPiece } from "./lyrics";
import { updateSettings } from "../../settings/store";

const LOOKUP_RETRY_MS = [30_000, 120_000] as const;
const SEEK_ACK_TIMEOUT_MS = 8_500;
let lookupSequence = Math.floor((performance.timeOrigin + performance.now()) * 1000);
const NO_LINES: LyricLine[] = [];
const INACTIVE: PlaybackCapabilities = { toggle: false, previous: false, next: false, seek: false };
const DEMO_CONTROLS: PlaybackCapabilities = { toggle: true, previous: true, next: true, seek: true };

class RequestCache<T> {
  private readonly values = new Map<string, { result: T; expires: number }>();
  private readonly pending = new Map<string, Promise<T>>();

  get(key: string, request: () => Promise<T>, ttl: (value: T) => number) {
    const cached = this.values.get(key);
    if (cached && cached.expires > Date.now()) return Promise.resolve(cached.result);
    const pending = this.pending.get(key);
    if (pending) return pending;
    const promise = request().then((result) => {
      this.values.delete(key);
      this.values.set(key, { result, expires: Date.now() + ttl(result) });
      if (this.values.size > 12) {
        const oldest = this.values.keys().next().value;
        if (oldest !== undefined) this.values.delete(oldest);
      }
      return result;
    }).finally(() => this.pending.delete(key));
    this.pending.set(key, promise);
    return promise;
  }
}

const pronunciationCache = new RequestCache<{ pieces: LyricPiece[][]; wantsDictionary: boolean } | null>();
const UNAVAILABLE: LyricDocument = { kind: "unavailable", lines: [] };
const DICTIONARY_SESSION = Date.now();

interface PlaybackValue {
  track: DemoTrack;
  active: boolean;
  playing: boolean;
  position: number;
  controls: PlaybackCapabilities;
  peekUntil: number;
  documentKind: LyricDocument["kind"] | undefined;
  lyricSource: LyricDocument["source"];
  dispatch: (action: PlaybackAction) => void;
  lyricPositionMs: number;
  pausedAt: number | null;
  dictionary: boolean | null;
  changeDictionary: (installed: boolean) => Promise<void>;
}

const PlaybackContext = createContext<PlaybackValue | null>(null);

export function usePlayback() {
  const playback = useContext(PlaybackContext);
  if (!playback) throw new Error("PlaybackProvider is missing");
  return playback;
}

export function PlaybackProvider({ children }: { children: ReactNode }) {
  const demo = useDemoStore();
  const settings = useSettings();
  const [native, setNative] = useState<NativePlayback | null>(null);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [sampledAt, setSampledAt] = useState(0);
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [lyricClock, setLyricClock] = useState({ at: 0, position: 0, key: "" });
  const [clock, setClock] = useState(0);
  const [seekRevision, setSeekRevision] = useState(0);
  const [optimisticSeek, setOptimisticSeek] = useState<{ id: number; session: number; positionMs: number; at: number } | null>(null);
  const [nativePeekUntil, setNativePeekUntil] = useState(0);
  const [dictionary, setDictionary] = useState<boolean | null>(null);
  const [dictionaryRevision, setDictionaryRevision] = useState(0);
  const [lookup, setLookup] = useState<{ key: string; value: LyricDocument }>();
  const [pronunciation, setPronunciation] = useState<{ key: string; value: LyricPiece[][] }>();
  const dictionaryWork = useRef<Promise<void> | null>(null);
  const seekSequence = useRef(0);

  useEffect(() => {
    if (!isNative || !settings.mediaEnabled) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let latestRevision = -1;
    let last: NativePlayback | null = null;
    let peekedTrackKey: string | undefined;
    let queued: PlaybackUpdate[] | null = [];
    const receive = (update: PlaybackUpdate) => {
      if (disposed || update.revision <= latestRevision) return;
      const before = last;
      if (update.kind === "media") {
        last = update.playback;
      } else {
        if (!last || last.session !== update.session) return;
        last = update.kind === "artwork" ? { ...last, artwork: update.artwork } : {
          ...last, positionMs: update.positionMs, durationMs: update.durationMs,
          playing: update.playing, rate: update.rate,
        };
      }
      latestRevision = update.revision;
      setNative(last);
      const trackChanged = last?.trackKey !== before?.trackKey;
      if (trackChanged || last?.browser !== before?.browser) {
        setRecording(last && {
          title: last.title, artist: last.artist, album: last.album, durationMs: last.durationMs, browser: last.browser,
        });
      }
      if (trackChanged) {
        peekedTrackKey = undefined;
        setNativePeekUntil(0);
      }
      if (update.kind === "artwork") return;
      if (last?.session !== before?.session) setOptimisticSeek(null);
      if (update.kind === "timeline" && update.seekId !== undefined) {
        setOptimisticSeek((pending) => pending?.id === update.seekId ? null : pending);
      }
      if (update.kind === "timeline" && update.seek) setSeekRevision(update.revision);
      const wallTime = Date.now();
      const now = performance.now();
      if (last?.playing && last.trackKey !== peekedTrackKey) {
        peekedTrackKey = last.trackKey;
        setNativePeekUntil(wallTime + 3000);
      }
      if (!last || last.playing || last.session !== before?.session) setPausedAt(null);
      else if (before.playing) setPausedAt(wallTime);
      setSampledAt(now);
      setClock(now);
    };

    void (async () => {
      unlisten = await mediaBridge.listen((update) => {
        if (queued) queued.push(update);
        else receive(update);
      });
      if (disposed) {
        unlisten();
        return;
      }
      await mediaBridge.enable(true);
      if (disposed) return;
      const initial = await mediaBridge.snapshot();
      receive({ kind: "media", ...initial });
      const notifications = queued;
      queued = null;
      notifications?.forEach(receive);
    })().catch(() => {
      queued = null;
      if (!disposed) setNative(null);
    });
    return () => {
      disposed = true;
      unlisten?.();
      void mediaBridge.enable(false).catch(() => {});
      setNative(null);
      setRecording(null);
      setPausedAt(null);
      setNativePeekUntil(0);
      setOptimisticSeek(null);
    };
  }, [settings.mediaEnabled]);

  useEffect(() => {
    if (!optimisticSeek) return;
    const timer = window.setTimeout(() => {
      setOptimisticSeek((pending) => pending === optimisticSeek ? null : pending);
    }, SEEK_ACK_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [optimisticSeek]);

  const playingNative = native?.playing ?? false;
  useEffect(() => {
    if (!isNative || !playingNative || !settings.mediaEnabled) return;
    const timer = window.setInterval(() => setClock(performance.now()), 80);
    return () => window.clearInterval(timer);
  }, [playingNative, settings.mediaEnabled]);

  useEffect(() => {
    if (!isNative) return;
    let current = true;
    void mediaBridge.dictionaryStatus().then((installed) => {
      if (current) setDictionary(installed);
    }).catch(() => {});
    return () => { current = false; };
  }, []);

  const changeDictionary = useCallback(async (installed: boolean, automatic = false) => {
    if (dictionaryWork.current) {
      if (automatic) return dictionaryWork.current;
      await dictionaryWork.current.catch(() => {});
    }
    updateSettings({ lyricsDictionaryChoice: automatic ? "attempted" : installed ? "enabled" : "disabled" });
    const work = (installed ? mediaBridge.installDictionary() : mediaBridge.removeDictionary()).then(() => {
      setDictionary(installed);
      setDictionaryRevision((revision) => revision + 1);
    });
    dictionaryWork.current = work;
    try {
      await work;
    } finally {
      if (dictionaryWork.current === work) dictionaryWork.current = null;
    }
  }, []);

  const title = native?.title ?? "";
  const artist = native?.artist ?? "";
  const album = native?.album ?? "";
  const durationMs = native?.durationMs ?? null;
  const sourceMask = LYRIC_SOURCES.map((source) => Number(settings.lyricSources.includes(source))).join("");
  const sources = useMemo(() => LYRIC_SOURCES.filter((_, index) => sourceMask[index] === "1"), [sourceMask]);
  const lookupKey = isNative && native && recording?.title.trim() &&
    settings.mediaEnabled && settings.lyricsEnabled && sources.length
    ? JSON.stringify([settings.mediaEnabled, recording, sourceMask])
    : "";
  useEffect(() => {
    if (!lookupKey || !recording) return;
    const track = recording;
    let current = true;
    let retry: number | undefined;
    let requestId: number | undefined;
    let attempts = 0;
    const fetch = async () => {
      requestId = ++lookupSequence;
      const value = await mediaBridge.lookup(track, sources, requestId).catch(() => UNAVAILABLE);
      if (!current) return;
      setLookup({ key: lookupKey, value });
      const delay = LOOKUP_RETRY_MS[attempts++];
      if (value.kind === "unavailable" && delay !== undefined) {
        retry = window.setTimeout(fetch, Math.max(delay, value.retryAfterMs ?? 0));
      }
    };
    void fetch();
    return () => {
      current = false;
      window.clearTimeout(retry);
      if (requestId !== undefined) void mediaBridge.cancelLookup(requestId).catch(() => {});
    };
  }, [lookupKey, recording, sources]);

  const document = lookupKey && lookup?.key === lookupKey ? lookup.value : undefined;
  const pronunciationKey = document?.lines.length && settings.lyricsPronunciation
    ? JSON.stringify([lookupKey, document.source, DICTIONARY_SESSION, dictionaryRevision, document.lines])
    : "";
  useEffect(() => {
    if (!pronunciationKey || !document) return;
    let current = true;
    void pronunciationCache.get(pronunciationKey, () => mediaBridge.pronounce(document.lines.map((line) => line.text))
      .catch(() => null), (pieces) => pieces ? 30 * 60_000 : LOOKUP_RETRY_MS[0]).then((pieces) => {
        if (!current || !pieces) return;
        setPronunciation({ key: pronunciationKey, value: pieces.pieces });
        if (pieces.wantsDictionary && dictionary === false && settings.lyricsDictionaryChoice === "unset") {
          void changeDictionary(true, true).catch(() => {});
        }
      });
    return () => { current = false; };
  }, [changeDictionary, dictionary, document, pronunciationKey, settings.lyricsDictionaryChoice]);

  const pieces = pronunciationKey && pronunciation?.key === pronunciationKey ? pronunciation.value : null;
  const lines = useMemo(() => {
    if (!document) return NO_LINES;
    return pieces ? document.lines.map((line, index) => ({ ...line, pieces: pieces[index] })) : document.lines;
  }, [document, pieces]);
  const session = native?.session;
  const nativeApp = native?.app ?? "";
  const artwork = native?.artwork;
  const nativeTrack = useMemo<DemoTrack>(() => ({
    id: String(session ?? "none"), title, artist, album, app: nativeApp,
    duration: (durationMs ?? 0) / 1000,
    artwork: artwork?.url ?? "/assets/album.svg", accent: artwork?.accent ?? "#eb9475",
    accent2: artwork?.accent ?? "#7d68c8", lyrics: lines,
  }), [album, artist, artwork, durationMs, lines, nativeApp, session, title]);
  const controls = isNative ? native?.controls ?? INACTIVE : DEMO_CONTROLS;

  const dispatch = (action: PlaybackAction) => {
    if (action.action !== "prepare" && !controls[action.action]) return;
    if (isNative) {
      if (session === undefined) return;
      if (action.action === "seek") {
        const millis = Math.max(0, Math.min(durationMs ?? 0, action.millis));
        const id = ++seekSequence.current;
        setOptimisticSeek({ id, session, positionMs: millis, at: performance.now() });
        void mediaBridge.control(session, { action: "seek", millis }, id)
          .catch(() => false)
          .then((accepted) => {
            if (!accepted) setOptimisticSeek((pending) => pending?.id === id ? null : pending);
          });
      } else {
        void mediaBridge.control(session, action).catch(() => false);
      }
      return;
    }
    switch (action.action) {
      case "toggle": demoActions.togglePlay(); break;
      case "next": demoActions.nextTrack(); break;
      case "previous": demoActions.prevTrack(); break;
      case "seek": demoActions.seekTrack(action.millis / 1000); break;
      case "prepare": break;
    }
  };

  const media = demo.data.media;
  const rate = native?.rate ?? 1;
  const pending = optimisticSeek?.session === session ? optimisticSeek : null;
  const extrapolated = playingNative ? Math.max(0, clock - (pending?.at ?? sampledAt)) * rate : 0;
  const positionMs = native
    ? Math.min(native.durationMs ?? Infinity, (pending?.positionMs ?? native.positionMs) + extrapolated)
    : 0;
  const correction = native?.lyricLeadMs ?? 0;
  const tunedMs = positionMs + correction + settings.lyricsOffsetMs;
  const lyricClockKey = JSON.stringify([session, lookupKey, document?.kind, seekRevision, pending?.id, settings.lyricsOffsetMs]);
  useEffect(() => {
    if (!isNative) return;
    setLyricClock((previous) => ({
      ...(previous.key === lyricClockKey ? stepLyricClock(previous, clock, tunedMs, playingNative, rate)
        : { at: clock, position: tunedMs }),
      key: lyricClockKey,
    }));
  }, [clock, lyricClockKey, playingNative, rate, tunedMs]);

  return (
    <PlaybackContext.Provider value={{
      track: isNative ? nativeTrack : getCurrentTrack(demo.data),
      active: isNative ? Boolean(native) : media.active,
      playing: isNative ? Boolean(native?.playing) : media.playing,
      position: isNative ? positionMs / 1000 : media.position,
      lyricPositionMs: isNative ? (lyricClock.key === lyricClockKey ? lyricClock.position : tunedMs) : media.position * 1000 + settings.lyricsOffsetMs,
      pausedAt: isNative ? pausedAt : null,
      controls,
      peekUntil: isNative ? nativePeekUntil : demo.peekUntil,
      documentKind: document?.kind ?? (native && !lookupKey ? "missing" : undefined),
      lyricSource: document?.source,
      dispatch,
      dictionary,
      changeDictionary,
    }}>
      {children}
    </PlaybackContext.Provider>
  );
}
