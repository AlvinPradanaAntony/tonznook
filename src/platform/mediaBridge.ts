import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { isNative } from "./windowBridge";
import type { LyricDocument, LyricPiece, LyricSource } from "../features/music/lyrics";

export interface Recording {
  title: string;
  artist: string;
  album: string;
  durationMs: number | null;
  browser?: boolean;
}

export interface PlaybackCapabilities {
  toggle: boolean;
  previous: boolean;
  next: boolean;
  seek: boolean;
}

export interface NativePlayback extends Recording {
  session: number;
  trackKey: string;
  app: string;
  appId: string;
  lyricLeadMs: number;
  positionMs: number;
  playing: boolean;
  rate: number;
  controls: PlaybackCapabilities;
  artwork: { url: string; accent: string } | null;
}

export type PlaybackAction = { action: "toggle" | "next" | "previous" | "prepare" }
  | { action: "seek"; millis: number };

export type PlaybackUpdate = { revision: number } & (
  | { kind: "media"; playback: NativePlayback | null }
  | ({ kind: "timeline"; seek?: boolean; seekId?: number } & Pick<NativePlayback, "session" | "positionMs" | "durationMs" | "playing" | "rate">)
  | { kind: "artwork"; session: number; artwork: NativePlayback["artwork"] }
);

let lifecycle = Promise.resolve();

export const mediaBridge = {
  snapshot: () => invoke<{ revision: number; playback: NativePlayback | null }>("media_snapshot"),
  listen: (receive: (update: PlaybackUpdate) => void) =>
    getCurrentWebviewWindow().listen<PlaybackUpdate>("music:playback", (event) => receive(event.payload)),
  enable: (enabled: boolean) => {
    lifecycle = lifecycle.catch(() => {}).then(() => invoke<void>("media_set_enabled", { enabled }));
    return lifecycle;
  },
  control: (session: number, action: PlaybackAction, seekId?: number) =>
    isNative ? invoke<boolean>("media_control", { session, action, seekId }) : Promise.resolve(false),
  lookup: (track: Recording, sources: readonly LyricSource[], requestId: number) =>
    isNative ? invoke<LyricDocument>("lyrics_lookup", { track, sources, requestId }) :
      Promise.resolve<LyricDocument>({ kind: "missing", lines: [] }),
  cancelLookup: (requestId: number) => invoke<void>("lyrics_cancel_lookup", { requestId }),
  pronounce: (lines: string[]) =>
    isNative ? invoke<{ pieces: LyricPiece[][]; wantsDictionary: boolean }>("lyrics_pronounce", { lines }) :
      Promise.resolve({ pieces: [], wantsDictionary: false }),
  dictionaryStatus: () => isNative ? invoke<boolean>("lyrics_dictionary_status") : Promise.resolve(false),
  installDictionary: () => isNative ? invoke<void>("lyrics_dictionary_install") : Promise.resolve(),
  removeDictionary: () => isNative ? invoke<void>("lyrics_dictionary_remove") : Promise.resolve(),
};
